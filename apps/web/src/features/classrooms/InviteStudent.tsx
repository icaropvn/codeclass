import { useState, type FormEvent } from 'react';
import { api } from '../../shared/api/client';

export function InviteStudent({ classroomId }: { classroomId: string }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [byCode, setByCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const params = { path: { classroomId } };
      const { response } = byCode
        ? await api.POST('/api/classrooms/{classroomId}/invitations/by-code', {
            params,
            body: { code },
          })
        : await api.POST('/api/classrooms/{classroomId}/invitations', {
            params,
            body: { email },
          });
      if (byCode && response.status === 404) {
        setError('Código ou turma indisponível. Confira os dados.');
        return;
      }
      if (!response.ok) throw new Error();
      setEmail('');
      setCode('');
      setMessage('Convite enviado.');
    } catch {
      setError('Não foi possível enviar o convite. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="room-form" onSubmit={(event) => void invite(event)}>
      {byCode ? (
        <label>
          Código de convite do aluno{' '}
          <input
            key="code"
            required
            maxLength={23}
            autoCapitalize="characters"
            spellCheck={false}
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
          />
        </label>
      ) : (
        <label>
          E-mail do aluno{' '}
          <input
            key="email"
            type="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
      )}{' '}
      <button disabled={busy} type="submit">
        Convidar aluno
      </button>{' '}
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setByCode(!byCode);
          setMessage('');
          setError('');
        }}
      >
        {byCode ? 'Usar e-mail' : 'Usar código de convite'}
      </button>
      {busy && <span role="status">Enviando convite...</span>}
      {error && <span role="alert">{error}</span>}
      {message && <span role="status"> {message}</span>}
    </form>
  );
}
