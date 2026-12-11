import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { Icon } from '../../shared/ui/Icon';
import { achievementNames } from '../assessments/achievement-names';
import { planNames, type LearningPlan } from '../plans/plan-names';
import { xpPerLevel } from '../progress/level-progress';
import { ProfileEditor } from './ProfileEditor';
import { ProfileAvatar, type AvatarProfile } from './ProfileAvatar';

type User = components['schemas']['SessionUserDto'];
type Profile = components['schemas']['ProfileDto'];
type Summary = components['schemas']['ProgressSummaryDto'];
type Stats = components['schemas']['StudyStatsDto'];
type Medal = components['schemas']['AchievementDto'];

const number = new Intl.NumberFormat('pt-BR');

export function ProfileScreen({
  user,
  profile,
  avatarProfile,
  profileError,
  plan,
  retryProfile,
  summary,
  summaryError,
  retrySummary,
  progressRevision,
  onSave,
  follow,
}: {
  user: User;
  profile: Profile | null;
  avatarProfile: AvatarProfile;
  profileError: boolean;
  plan: LearningPlan | null;
  retryProfile: () => void;
  summary: Summary | null;
  summaryError: boolean;
  retrySummary: () => void;
  progressRevision: number;
  onSave: (profile: Profile) => void;
  follow: (event: MouseEvent<HTMLAnchorElement>, path: string) => void;
}) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [medals, setMedals] = useState<Medal[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const code = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    void Promise.allSettled([
      api.GET('/api/progress/study-stats', { params: { query: { timeZone } } }),
      api.GET('/api/achievements'),
    ]).then(([study, awards]) => {
      if (!active) return;
      if (study.status === 'fulfilled' && study.value.data)
        setStats(study.value.data);
      if (awards.status === 'fulfilled' && awards.value.data)
        setMedals(awards.value.data);
      setError(
        [study, awards].some(
          (result) =>
            result.status === 'rejected' ||
            !result.value.response.ok ||
            !result.value.data,
        ),
      );
    });
    return () => {
      active = false;
    };
  }, [retry, progressRevision]);

  async function copyCode() {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(profile.inviteCode);
      setCopyMessage('Código copiado.');
    } catch {
      const selection = window.getSelection();
      if (selection && code.current) {
        const range = document.createRange();
        range.selectNodeContents(code.current);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setCopyMessage('Copie o código selecionado.');
    }
  }

  const remainder = summary ? summary.xp % xpPerLevel : 0;
  const metrics =
    stats &&
    ([
      ['Lições concluídas', stats.lessons],
      ['Exercícios resolvidos', stats.exercises],
      ['Trilhas finalizadas', stats.tracks],
      ['Dias de estudo', stats.studyDays],
    ] as const);

  return (
    <div className="profile-screen">
      <header className="page-welcome">
        <h1>Meu perfil</h1>
      </header>
      <div className="profile-overview">
        <section className="profile-identity" aria-labelledby="profile-name">
          <div className="profile-person">
            <ProfileAvatar photo={profile?.avatar} profile={avatarProfile} />
            <div className="profile-person-copy">
              <h2 id="profile-name">{profile?.name ?? user.name}</h2>
              {profile?.bio && <p>{profile.bio}</p>}
              <a
                className="action"
                href="/planos"
                onClick={(event) => follow(event, '/planos')}
              >
                {plan
                  ? `Plano ${planNames[plan]} · Gerenciar plano`
                  : 'Ver planos'}
              </a>
            </div>
            <button
              className="action"
              type="button"
              disabled={!profile}
              onClick={() => setEditing(true)}
            >
              <Icon name="edit" /> Editar perfil
            </button>
          </div>
          {summary && (
            <div className="profile-level">
              <div className="profile-level-top">
                <strong>Nível {summary.level}</strong>
                <span>
                  {number.format(remainder)} / {number.format(xpPerLevel)} XP
                </span>
              </div>
              <progress
                value={remainder}
                max={xpPerLevel}
                aria-label={`Progresso até o nível ${summary.level + 1}`}
              />
              <p>
                Faltam {number.format(xpPerLevel - remainder)} XP para o nível{' '}
                {summary.level + 1}.
              </p>
            </div>
          )}
          {summaryError && (
            <p role="alert">
              Não foi possível carregar o progresso.{' '}
              <button onClick={retrySummary}>Tentar novamente</button>
            </p>
          )}
          {saveMessage && <p role="status">{saveMessage}</p>}
        </section>
        <section
          className="profile-invite"
          aria-labelledby="profile-invite-title"
        >
          <div>
            <h2 id="profile-invite-title">Meu código de convite</h2>
            <p>
              Compartilhe este código com o responsável pela turma para receber
              um convite por e-mail.
            </p>
          </div>
          {profile && (
            <div className="profile-code-row">
              <code ref={code}>{profile.inviteCode}</code>
              <button
                className="profile-action"
                type="button"
                onClick={() => void copyCode()}
              >
                <Icon name="copy" /> Copiar código
              </button>
            </div>
          )}
          {!profile && !profileError && (
            <p role="status">Carregando código...</p>
          )}
          <p role="status">{copyMessage}</p>
        </section>
      </div>
      {profileError && (
        <p role="alert">
          Não foi possível carregar o perfil.{' '}
          <button type="button" onClick={retryProfile}>
            Tentar novamente
          </button>
        </p>
      )}
      {error && (
        <p role="alert">
          Não foi possível carregar todas as informações de estudo.{' '}
          <button type="button" onClick={() => setRetry((value) => value + 1)}>
            Tentar novamente
          </button>
        </p>
      )}
      <section aria-labelledby="profile-stats-title">
        <div className="section-heading">
          <h2 id="profile-stats-title">Estatísticas de estudo</h2>
          <a
            className="action"
            href="/progresso"
            onClick={(event) => follow(event, '/progresso')}
          >
            Ver desempenho
          </a>
        </div>
        {metrics ? (
          <dl className="progress-metrics">
            {metrics.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{number.format(value)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          !error && <p role="status">Carregando estatísticas...</p>
        )}
      </section>
      <section aria-labelledby="profile-medals-title">
        <div className="section-heading">
          <h2 id="profile-medals-title">Medalhas conquistadas</h2>
        </div>
        {medals?.length ? (
          <ul className="profile-medals">
            {medals.map((medal) => (
              <li className="info-card achievement-card" key={medal.key}>
                <Icon name="medal" />
                <div>
                  <h3>
                    {medal.title ?? achievementNames[medal.key] ?? medal.key}
                  </h3>
                  <p>
                    Conquistada em{' '}
                    {new Date(medal.awardedAt).toLocaleDateString('pt-BR')}.
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : medals ? (
          <div className="info-card profile-empty-medals">
            <Icon name="medal" />
            <div>
              <h3>Nenhuma medalha conquistada</h3>
              <p>Avance nas atividades e trilhas para conquistar medalhas.</p>
            </div>
            <a
              className="action"
              href="/desafios"
              onClick={(event) => follow(event, '/desafios')}
            >
              Ver desafios
            </a>
          </div>
        ) : (
          !error && <p role="status">Carregando medalhas...</p>
        )}
      </section>
      {editing && profile && (
        <ProfileEditor
          profile={profile}
          avatarProfile={avatarProfile}
          onClose={() => setEditing(false)}
          onSave={(next) => {
            onSave(next);
            setSaveMessage('Perfil atualizado.');
          }}
        />
      )}
    </div>
  );
}
