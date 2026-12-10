import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Profile = components['schemas']['ProfileDto'];
const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxAvatarLength = 80_000;

async function preparePhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) throw new Error();
    const side = Math.min(bitmap.width, bitmap.height);
    context.fillStyle = '#edf0ff';
    context.fillRect(0, 0, 256, 256);
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    for (const quality of [0.82, 0.65, 0.45, 0.25, 0]) {
      const image = canvas.toDataURL('image/jpeg', quality);
      if (!image.startsWith('data:image/jpeg;base64,')) throw new Error();
      if (image.length <= maxAvatarLength) return image;
    }
    throw new Error();
  } finally {
    bitmap.close();
  }
}

export function ProfileEditor({
  profile,
  onSave,
  onClose,
}: {
  profile: Profile;
  onSave: (profile: Profile) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const name = String(values.get('name') ?? '').trim();
    const bio = String(values.get('bio') ?? '').trim();
    const file = values.get('avatar');
    const photo = file instanceof File && file.size > 0 ? file : null;
    if (!name) {
      setError('Informe um nome de exibição.');
      return;
    }
    if (photo && !photoTypes.includes(photo.type)) {
      setError('Escolha uma imagem JPG, PNG ou WebP.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      let avatar: string | null | undefined = values.has('reset-avatar')
        ? null
        : undefined;
      if (photo) {
        try {
          avatar = await preparePhoto(photo);
        } catch {
          setError('Não foi possível abrir a foto. Escolha outra imagem.');
          return;
        }
      }
      const { data, response } = await api.PATCH('/api/auth/profile', {
        body: { name, bio, avatar },
      });
      if (!response.ok || !data) throw new Error();
      onSave(data);
      dialog.current?.close();
    } catch {
      setError('Não foi possível salvar o perfil. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="profile-editor"
      aria-labelledby="profile-editor-title"
      onClose={onClose}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      <h2 id="profile-editor-title">Editar perfil</h2>
      <form onSubmit={(event) => void save(event)}>
        <fieldset disabled={busy}>
          <label>
            Nome de exibição
            <input
              name="name"
              defaultValue={profile.name}
              maxLength={100}
              required
              autoComplete="nickname"
            />
          </label>
          <label>
            Bio (opcional)
            <textarea
              name="bio"
              defaultValue={profile.bio}
              maxLength={160}
              rows={3}
            />
          </label>
          <label>
            Foto do perfil
            <input
              name="avatar"
              type="file"
              accept={photoTypes.join(',')}
              aria-describedby="profile-photo-hint"
            />
          </label>
          <small id="profile-photo-hint">JPG, PNG ou WebP.</small>
          {profile.avatar && (
            <label className="profile-reset">
              <input name="reset-avatar" type="checkbox" />
              Usar a foto padrão
            </label>
          )}
          <div className="profile-editor-actions">
            <button type="button" onClick={() => dialog.current?.close()}>
              Cancelar
            </button>
            <button className="profile-action" type="submit">
              Salvar alterações
            </button>
          </div>
        </fieldset>
        {busy && <p role="status">Salvando perfil...</p>}
        {error && <p role="alert">{error}</p>}
      </form>
    </dialog>
  );
}
