import { useState, type FormEvent } from 'react';
import { api } from '../../shared/api/client';

export function InviteStudent({ classroomId }: { classroomId: string }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const { response } = await api.POST(
        '/api/classrooms/{classroomId}/invitations',
        {
          params: { path: { classroomId } },
          body: { email },
        },
      );
      if (!response.ok) throw new Error();
      setEmail('');
      setMessage('Convite enviado.');
    } catch {
      setMessage('Não foi possível enviar o convite. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(event) => void invite(event)}>
      <label>
        E-mail do aluno{' '}
        <input
          type="email"
          maxLength={254}
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>{' '}
      <button disabled={busy} type="submit">
        Convidar aluno
      </button>
      {message && <span role="status"> {message}</span>}
    </form>
  );
}
