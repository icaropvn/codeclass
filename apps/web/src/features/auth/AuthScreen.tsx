import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type User = components['schemas']['UserDto'];
type Mode = 'login' | 'register' | 'forgot' | 'reset';

export function AuthScreen({
  user,
  onUserChange,
  canLeave,
  disableActions,
}: {
  user: User | null;
  onUserChange: (user: User | null) => void;
  canLeave: () => boolean;
  disableActions: boolean;
}) {
  const [resetToken, setResetToken] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('redefinir-senha'),
  );
  const [mode, setMode] = useState<Mode>(resetToken ? 'reset' : 'login');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    function readResetLink() {
      const token = new URLSearchParams(window.location.hash.slice(1)).get(
        'redefinir-senha',
      );
      if (!token) return;
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search,
      );
      setResetToken(token);
      setMode('reset');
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
  }, [onUserChange]);

  function selectMode(next: Mode) {
    setMode(next);
    setError('');
    setMessage('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === 'reset' && !canLeave()) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '');
    const password = String(form.get('password') ?? '');
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (mode === 'register') {
        const { response } = await api.POST('/api/auth/register', {
          body: { name: String(form.get('name') ?? ''), email, password },
        });
        if (!response.ok) throw new Error('Cadastro recusado');
        setMode('login');
        setMessage('Conta criada. Entre com seu e-mail e senha.');
      } else if (mode === 'login') {
        const { data, response } = await api.POST('/api/auth/login', {
          body: { email, password },
        });
        if (!response.ok || !data) throw new Error('Entrada recusada');
        onUserChange(data);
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
      setBusy(false);
    }
  }

  async function logout() {
    if (!canLeave()) return;
    setBusy(true);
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
      setBusy(false);
    }
  }

  if (user && mode !== 'reset')
    return (
      <section aria-label="Conta">
        <p>
          Conectado como {user.name} ({user.email}).
        </p>
        <button disabled={busy || disableActions} onClick={() => void logout()}>
          Sair
        </button>
        {error && <p role="alert">{error}</p>}
      </section>
    );

  return (
    <section aria-labelledby="auth-title">
      <h2 id="auth-title">
        {mode === 'register'
          ? 'Criar conta'
          : mode === 'forgot'
            ? 'Recuperar senha'
            : mode === 'reset'
              ? 'Definir nova senha'
              : 'Entrar'}
      </h2>
      <form onSubmit={(event) => void submit(event)}>
        {mode === 'register' && (
          <p>
            <label>
              Nome{' '}
              <input name="name" required maxLength={100} autoComplete="name" />
            </label>
          </p>
        )}
        {mode !== 'reset' && (
          <p>
            <label>
              E-mail{' '}
              <input
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
              />
            </label>
          </p>
        )}
        {mode !== 'forgot' && (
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
            : mode === 'forgot'
              ? 'Enviar instruções'
              : mode === 'reset'
                ? 'Alterar senha'
                : 'Entrar'}
        </button>
      </form>
      {mode !== 'login' && (
        <button disabled={busy} onClick={() => selectMode('login')}>
          Voltar para entrar
        </button>
      )}
      {mode === 'login' && (
        <p>
          <button disabled={busy} onClick={() => selectMode('register')}>
            Criar conta
          </button>{' '}
          <button disabled={busy} onClick={() => selectMode('forgot')}>
            Esqueci minha senha
          </button>
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
