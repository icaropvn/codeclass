import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { DemoProfiles, signInDemo } from './DemoProfiles';

type User = components['schemas']['SessionUserDto'];
type Mode = 'login' | 'register' | 'forgot' | 'reset' | 'resend' | 'verify';

export function AuthScreen({
  user,
  onUserChange,
  canLeave,
  disableActions,
  onAuthLink,
  onSignedIn,
  signedInView,
}: {
  user: User | null;
  onUserChange: (user: User | null) => void;
  canLeave: () => Promise<boolean>;
  disableActions: boolean;
  onAuthLink: () => void;
  onSignedIn: () => void;
  signedInView: ReactNode;
}) {
  const [resetToken, setResetToken] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('redefinir-senha'),
  );
  const [verificationToken, setVerificationToken] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('confirmar-email'),
  );
  const [mode, setMode] = useState<Mode>(
    resetToken ? 'reset' : verificationToken ? 'verify' : 'login',
  );
  const [pending, setPending] = useState<Mode | 'demo' | 'logout' | null>(null);
  const busy = pending !== null;
  const pendingMessage =
    pending &&
    {
      login: 'Entrando...',
      register: 'Criando conta...',
      resend: 'Solicitando reenvio da confirmação...',
      verify: 'Confirmando e-mail...',
      forgot: 'Solicitando instruções de recuperação...',
      reset: 'Alterando senha...',
      demo: 'Entrando com o perfil de teste...',
      logout: 'Encerrando sessão...',
    }[pending];
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const emailField = useRef<HTMLInputElement>(null);
  const showDemo =
    import.meta.env.DEV && import.meta.env.CODECLASS_DEMO && mode === 'login';

  useEffect(() => {
    function readResetLink() {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const reset = hash.get('redefinir-senha');
      const verification = hash.get('confirmar-email');
      if (!reset && !verification) return;
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
      if (reset) {
        setResetToken(reset);
        setMode('reset');
      } else {
        setVerificationToken(verification);
        setMode('verify');
      }
      setError('');
      setMessage('');
      onAuthLink();
    }
    window.addEventListener('hashchange', readResetLink);
    readResetLink();
    let active = true;
    void api
      .GET('/api/auth/me')
      .then(({ data }) => {
        if (active && data) onUserChange(data);
      })
      .catch(() => {});
    return () => {
      active = false;
      window.removeEventListener('hashchange', readResetLink);
    };
  }, [onUserChange, onAuthLink]);

  function selectMode(next: Mode) {
    setMode(next);
    setError('');
    setMessage('');
  }

  async function openDemo({
    key,
    pendingEmail,
  }: {
    key: string;
    pendingEmail?: string;
  }) {
    setPending('demo');
    setError('');
    setMessage('');
    try {
      const result = await signInDemo(key);
      if (result.status === 403 && pendingEmail && emailField.current) {
        emailField.current.value = pendingEmail;
        setError(
          'O e-mail deste perfil está pendente. Use Reenviar confirmação e abra o link no Mailpit.',
        );
        return;
      }
      if (result.status === 429) {
        setError(
          'Muitas tentativas de entrada. Aguarde um minuto e tente novamente.',
        );
        return;
      }
      if (!result.ok) throw new Error();
      const { data, response } = await api.GET('/api/auth/me');
      if (!response.ok || !data) throw new Error();
      onUserChange(data);
      onSignedIn();
    } catch {
      setError(
        'Não foi possível entrar com o perfil de teste. Tente novamente.',
      );
    } finally {
      setPending(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '');
    const password = String(form.get('password') ?? '');
    if ((mode === 'reset' || mode === 'verify') && !(await canLeave())) return;
    setPending(mode);
    setError('');
    setMessage('');
    try {
      if (mode === 'register') {
        const { data, response } = await api.POST('/api/auth/register', {
          body: { name: String(form.get('name') ?? ''), email, password },
        });
        if (!response.ok || !data) throw new Error('Cadastro recusado');
        setMode('login');
        setMessage(
          data.emailVerificationRequired === false
            ? 'Conta criada. Você já pode entrar.'
            : data.verificationEmailSent
              ? 'Conta criada. Confirme seu e-mail antes de entrar.'
              : 'Conta criada, mas não foi possível enviar a confirmação. Solicite o reenvio.',
        );
      } else if (mode === 'login') {
        const { data, response } = await api.POST('/api/auth/login', {
          body: { email, password },
        });
        if (response.status === 403) {
          setError(
            'Confirme seu e-mail antes de entrar. Se precisar, solicite o reenvio.',
          );
          return;
        }
        if (!response.ok || !data) throw new Error('Entrada recusada');
        onUserChange(data);
        onSignedIn();
      } else if (mode === 'resend') {
        const { response } = await api.POST(
          '/api/auth/request-email-verification',
          { body: { email } },
        );
        if (!response.ok) throw new Error('Solicitação recusada');
        setMessage(
          'Se houver uma conta pendente com este e-mail, enviaremos a confirmação.',
        );
      } else if (mode === 'verify') {
        if (!verificationToken) throw new Error('Link inválido');
        const { response } = await api.POST('/api/auth/confirm-email', {
          body: { token: verificationToken },
        });
        if (!response.ok) throw new Error('Link inválido');
        setVerificationToken(null);
        setMode('login');
        setMessage('E-mail confirmado. Entre para continuar.');
      } else if (mode === 'forgot') {
        const { response } = await api.POST('/api/auth/forgot-password', {
          body: { email },
        });
        if (!response.ok) throw new Error('Solicitação recusada');
        setMessage(
          'Se houver uma conta com este e-mail, enviaremos as instruções.',
        );
      } else {
        if (!resetToken) throw new Error('Link inválido');
        const { response } = await api.POST('/api/auth/reset-password', {
          body: { token: resetToken, password },
        });
        if (!response.ok) throw new Error('Redefinição recusada');
        setResetToken(null);
        onUserChange(null);
        setMode('login');
        setMessage('Senha alterada. Entre novamente.');
      }
    } catch {
      setError(
        'Não foi possível concluir. Verifique os dados e tente novamente.',
      );
    } finally {
      setPending(null);
    }
  }

  async function logout() {
    if (!(await canLeave())) return;
    setPending('logout');
    setError('');
    try {
      const { response } = await api.POST('/api/auth/logout');
      if (!response.ok && response.status !== 401)
        throw new Error('Saída recusada');
      onUserChange(null);
      setMessage('Sessão encerrada.');
    } catch {
      setError('Não foi possível sair. Tente novamente.');
    } finally {
      setPending(null);
    }
  }

  if (user && mode !== 'reset' && mode !== 'verify')
    return (
      <div className="profile-session">
        {signedInView}
        <div className="profile-session-actions">
          <button
            disabled={busy || disableActions}
            onClick={() => void logout()}
          >
            Sair
          </button>
          {pendingMessage && <p role="status">{pendingMessage}</p>}
          {error && <p role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
        </div>
      </div>
    );

  return (
    <section aria-labelledby="auth-title">
      <h2 id="auth-title">
        {mode === 'register'
          ? 'Criar conta'
          : mode === 'resend'
            ? 'Reenviar confirmação'
            : mode === 'verify'
              ? 'Confirmar e-mail'
              : mode === 'forgot'
                ? 'Recuperar senha'
                : mode === 'reset'
                  ? 'Definir nova senha'
                  : 'Entrar'}
      </h2>
      {showDemo && <DemoProfiles busy={busy} onSelect={openDemo} />}
      {showDemo && error && <p role="alert">{error}</p>}
      <form onSubmit={(event) => void submit(event)}>
        {mode === 'register' && (
          <p>
            <label>
              Nome{' '}
              <input name="name" required maxLength={100} autoComplete="name" />
            </label>
          </p>
        )}
        {mode !== 'reset' && mode !== 'verify' && (
          <p>
            <label>
              E-mail{' '}
              <input
                ref={emailField}
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
              />
            </label>
          </p>
        )}
        {mode !== 'forgot' && mode !== 'resend' && mode !== 'verify' && (
          <p>
            <label>
              Senha{' '}
              <input
                name="password"
                type="password"
                required
                minLength={mode === 'login' ? 1 : 12}
                maxLength={128}
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
              />
            </label>
          </p>
        )}
        <button type="submit" disabled={busy}>
          {mode === 'register'
            ? 'Cadastrar'
            : mode === 'resend'
              ? 'Reenviar e-mail'
              : mode === 'verify'
                ? 'Confirmar e-mail'
                : mode === 'forgot'
                  ? 'Enviar instruções'
                  : mode === 'reset'
                    ? 'Alterar senha'
                    : 'Entrar'}
        </button>
      </form>
      {mode !== 'login' && (
        <button
          className="action"
          type="button"
          disabled={busy}
          onClick={() => selectMode('login')}
        >
          Voltar para entrar
        </button>
      )}
      {mode === 'login' && (
        <div className="auth-actions">
          <button
            className="action"
            type="button"
            disabled={busy}
            onClick={() => selectMode('register')}
          >
            Criar conta
          </button>
          <button
            className="action"
            type="button"
            disabled={busy}
            onClick={() => selectMode('forgot')}
          >
            Esqueci minha senha
          </button>
          <button
            className="action"
            type="button"
            disabled={busy}
            onClick={() => selectMode('resend')}
          >
            Reenviar confirmação
          </button>
        </div>
      )}
      {pendingMessage && <p role="status">{pendingMessage}</p>}
      {message && <p role="status">{message}</p>}
      {!showDemo && error && <p role="alert">{error}</p>}
    </section>
  );
}
