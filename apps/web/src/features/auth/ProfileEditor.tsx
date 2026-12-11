import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { Icon } from '../../shared/ui/Icon';
import { ProfileAvatar, type AvatarProfile } from './ProfileAvatar';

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
  avatarProfile,
  onSave,
  onClose,
}: {
  profile: Profile;
  avatarProfile: AvatarProfile;
  onSave: (profile: Profile) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [avatar, setAvatar] = useState<string | null>();
  const [error, setError] = useState('');
  const photo = avatar === undefined ? profile.avatar : avatar;
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  async function selectPhoto(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!photoTypes.includes(file.type)) {
      setError('Escolha uma imagem JPG, PNG ou WebP.');
      return;
    }
    setPreparingPhoto(true);
    setError('');
    try {
      setAvatar(await preparePhoto(file));
    } catch {
      setError('Não foi possível abrir a foto. Escolha outra imagem.');
    } finally {
      setPreparingPhoto(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || preparingPhoto) return;
    const values = new FormData(event.currentTarget);
    const name = String(values.get('name') ?? '').trim();
    const bio = String(values.get('bio') ?? '').trim();
    if (!name) {
      setError('Informe um nome de exibição.');
      return;
    }
    setBusy(true);
    setError('');
    try {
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
          <div className="profile-photo-picker">
            <button
              className="profile-photo-preview"
              type="button"
              disabled={preparingPhoto}
              aria-label="Escolher foto de perfil"
              aria-describedby="profile-photo-hint"
              onClick={() => photoInput.current?.click()}
            >
              <ProfileAvatar photo={photo} profile={avatarProfile} />
              <span className="profile-photo-overlay" aria-hidden="true">
                <Icon name="edit" />
              </span>
            </button>
            <input
              ref={photoInput}
              aria-label="Foto do perfil"
              type="file"
              accept={photoTypes.join(',')}
              onChange={(event) => void selectPhoto(event.currentTarget)}
              hidden
            />
            <small id="profile-photo-hint">
              Escolher foto em JPG, PNG ou WebP.
            </small>
            {photo && (
              <button
                type="button"
                disabled={preparingPhoto}
                onClick={() => {
                  setAvatar(null);
                  setError('');
                }}
              >
                Remover foto de perfil
              </button>
            )}
          </div>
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
          <div className="profile-editor-actions">
            <button type="button" onClick={() => dialog.current?.close()}>
              Cancelar
            </button>
            <button
              className="profile-action"
              type="submit"
              disabled={preparingPhoto}
            >
              Salvar alterações
            </button>
          </div>
        </fieldset>
        {busy && <p role="status">Salvando perfil...</p>}
        {preparingPhoto && <p role="status">Preparando foto...</p>}
        {error && <p role="alert">{error}</p>}
      </form>
    </dialog>
  );
}
