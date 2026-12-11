BEGIN;

GRANT USAGE ON SCHEMA public TO codeclass_api, codeclass_worker, codeclass_monitor;

-- The API serves all application domains. Schema changes and migration
-- records remain under the maintenance identity.
DO $$
DECLARE
  relation record;
BEGIN
  FOR relation IN
    SELECT schemaname, tablename
    FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  LOOP
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I.%I TO codeclass_api',
      relation.schemaname, relation.tablename
    );
  END LOOP;
END
$$;

-- The worker reads submission snapshots and only changes grading state.
GRANT SELECT ON public."Submission", public."SubmissionTestCase" TO codeclass_worker;
GRANT UPDATE (status, "nextCheckAt", "leaseOwner", "leaseUntil", feedback)
  ON public."Submission" TO codeclass_worker;
GRANT UPDATE (status, "executorToken", "sentAt")
  ON public."SubmissionTestCase" TO codeclass_worker;
GRANT SELECT (id, "submissionId") ON public."AssessmentRunItem" TO codeclass_worker;

-- Locking a user row for reward settlement requires UPDATE privilege on
-- a column. Keep it limited to the identifier used in that lock.
GRANT SELECT (id), UPDATE (id) ON public."User" TO codeclass_worker;
GRANT SELECT ("academicTestActive", "studentTestActive") ON public."User" TO codeclass_worker;
GRANT SELECT (id, "trackId", published, kind, position) ON public."Activity" TO codeclass_worker;
GRANT SELECT (id, published) ON public."LearningTrack" TO codeclass_worker;
GRANT SELECT (slug) ON public."LearningTrack" TO codeclass_worker;
GRANT SELECT ("userId", status, "validUntil", plan) ON public."Subscription" TO codeclass_worker;
GRANT SELECT (id, "archivedAt") ON public."Classroom" TO codeclass_worker;
GRANT SELECT (id, "classroomId", "userId") ON public."ClassroomMember" TO codeclass_worker;
GRANT SELECT (id, "activityId", "classroomId") ON public."ClassroomAssignment" TO codeclass_worker;
GRANT SELECT, INSERT ON public."ActivityCompletion", public."UserAchievement" TO codeclass_worker;
GRANT SELECT, INSERT ON public."DailyChallengeDay" TO codeclass_worker;
GRANT INSERT ON public."ChallengeXpAward" TO codeclass_worker;
GRANT SELECT ON public."DailyMissionDefinition", public."GeneralChallengeList",
  public."GeneralChallengeDefinition" TO codeclass_worker;
GRANT UPDATE ("codingIds", "completedKeys") ON public."DailyChallengeDay" TO codeclass_worker;
GRANT SELECT ("userId", "activityId"), DELETE ON public."ActivityTimeSession" TO codeclass_worker;
GRANT SELECT, INSERT, UPDATE ON public."WorkerHeartbeat" TO codeclass_worker;

GRANT SELECT (id, status, "createdAt", "nextCheckAt", "rewardEligible")
  ON public."Submission" TO codeclass_monitor;
GRANT SELECT (id, "submissionId") ON public."SubmissionTestCase",
  public."AssessmentRunItem" TO codeclass_monitor;
GRANT SELECT ON public."WorkerHeartbeat" TO codeclass_monitor;
GRANT SELECT (id, "finishedAt", "expiresAt", "sweepRetryAt")
  ON public."AssessmentRun" TO codeclass_monitor;

COMMIT;
