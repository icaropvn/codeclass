import { useEffect, useState } from 'react';

const endpoint = '/__codeclass_demo';

type DemoProfile = { key: string; label: string; pendingEmail?: string };

export function DemoProfiles({
  busy,
  onSelect,
}: {
  busy: boolean;
  onSelect: (profile: DemoProfile) => Promise<void>;
}) {
  const [profiles, setProfiles] = useState<DemoProfile[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint + '/', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setProfiles((await response.json()) as DemoProfile[]);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="demo-profiles" aria-labelledby="demo-profiles-title">
      <h3 id="demo-profiles-title">Perfis de teste</h3>
      {error && (
        <p role="alert">Não foi possível carregar os perfis de teste.</p>
      )}
      {!error && profiles.length === 0 && (
        <p role="status">Carregando perfis…</p>
      )}
      <div className="demo-profile-actions">
        {profiles.map((profile) => (
          <button
            key={profile.key}
            type="button"
            disabled={busy}
            onClick={() => void onSelect(profile)}
          >
            {profile.label}
          </button>
        ))}
      </div>
      <a className="action" href="/">
        Continuar como visitante
      </a>
    </section>
  );
}

export function signInDemo(key: string) {
  return fetch(`${endpoint}/${encodeURIComponent(key)}`, { method: 'POST' });
}
