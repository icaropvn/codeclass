import { useState, type FormEvent } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Track = components['schemas']['TrackSummaryDto'];
type Detail = components['schemas']['TrackDetailDto'];

function endOfLocalDay(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  const offset = -new Date(
    year,
    month - 1,
    day,
    23,
    59,
    59,
    999,
  ).getTimezoneOffset();
  const sign = offset < 0 ? '-' : '+';
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
  const minutes = String(Math.abs(offset) % 60).padStart(2, '0');
  return `${date}T23:59:59.999${sign}${hours}:${minutes}`;
}

export function AssignActivity({
  classroomId,
  onAssigned,
}: {
  classroomId: string;
  onAssigned: () => void;
}) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [track, setTrack] = useState<Detail | null>(null);
  const [trackId, setTrackId] = useState('');
  const [activityId, setActivityId] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function loadTracks() {
    setBusy(true);
    setMessage('');
    try {
      const { data, response } = await api.GET('/api/tracks');
      if (!response.ok || !data) throw new Error();
      setTracks(data);
    } catch {
      setMessage('Não foi possível carregar as trilhas.');
    } finally {
      setBusy(false);
    }
  }
  async function chooseTrack(id: string) {
    setTrackId(id);
    setActivityId('');
    setTrack(null);
    setMessage('');
    if (!id) return;
    setBusy(true);
    try {
      const { data, response } = await api.GET('/api/tracks/{trackId}', {
        params: { path: { trackId: id } },
      });
      if (!response.ok || !data) throw new Error();
      setTrack(data);
    } catch {
      setMessage('Não foi possível carregar as atividades.');
    } finally {
      setBusy(false);
    }
  }
  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const { response } = await api.POST(
        '/api/classrooms/{classroomId}/assignments',
        {
          params: { path: { classroomId } },
          body: { activityId, dueAt: date ? endOfLocalDay(date) : null },
        },
      );
      if (response.status === 409) {
        setMessage('Atividade já atribuída; o prazo anterior foi mantido.');
        return;
      }
      if (!response.ok) throw new Error();
      setMessage('Atividade atribuída.');
      onAssigned();
    } catch {
      setMessage('Não foi possível atribuir a atividade. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      {!tracks && (
        <button disabled={busy} onClick={() => void loadTracks()}>
          Atribuir atividade
        </button>
      )}
      {tracks && (
        <form className="room-form" onSubmit={(event) => void assign(event)}>
          <label>
            Trilha{' '}
            <select
              disabled={busy}
              value={trackId}
              onChange={(event) => void chooseTrack(event.target.value)}
              required
            >
              <option value="">Selecione</option>
              {tracks.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>{' '}
          <label>
            Atividade{' '}
            <select
              disabled={busy || !track}
              value={activityId}
              onChange={(event) => setActivityId(event.target.value)}
              required
            >
              <option value="">Selecione</option>
              {track?.activities.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>{' '}
          <label>
            Prazo opcional{' '}
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>{' '}
          <button type="submit" disabled={busy || !activityId}>
            Confirmar atribuição
          </button>
          <p>O prazo termina às 23h59 no seu horário local.</p>
        </form>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
