import { ChallengeJourney } from './ChallengeJourney';

export function ChallengesPanel({
  revision,
  onOpenTracks,
  onProgressChanged,
}: {
  revision: number;
  onOpenTracks: () => void;
  onProgressChanged: () => void;
}) {
  return (
    <section className="challenges-panel" aria-labelledby="challenges-heading">
      <button className="action" onClick={onOpenTracks}>
        Explorar trilhas
      </button>
      <ChallengeJourney
        revision={revision}
        onProgressChanged={onProgressChanged}
      />
    </section>
  );
}
