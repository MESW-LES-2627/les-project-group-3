# Retrospective

### What we did well

- **CI/CD was reliable for the iteration.** The pipeline ran consistently and
  caught issues before changes were merged, so we had a more dependable basis for
  integrating the work completed this sprint.
- **Staging and deployment separation worked as intended.** Features were tested
  in a staging environment before reaching production, and the deployment setup
  made it easier to verify that frontend, backend and database changes work together.

### What we'll do differently

- **We will balance the work across team members.** This iteration, some people
  received too many tasks and were unable to finish everything assigned to them.
  In the next iteration, we should estimate and distribute the backlog differently.
- **Administration was not fully scoped until implementation started**, next iteration we should focus more on subdividing issues into more specific chunks.
- **We will use the backlog filled during this iteration.** At the last iteration
  review, we were asked to pick work from this newly updated backlog, so for the
  next sprint we will select issues from it rather than starting with an unplanned
  set of tasks.

### Puzzles

- **How should email notifications be expanded?** The backend email service exists,
  but US-33 and AT-28 are still open. We need to decide which adoption transitions
  send email and how delivery failures are retried or shown.
- **How much notification history should the application keep?** Notifications are
  currently limited to 30 in the UI and have no cleanup policy. We need a retention
  rule and should decide whether unread notifications are merged or kept per event.
- **How should moderation actions evolve?** The current reporting flow and admin
  review distinguish listings, requests and conversations. We must align dismissal,
  suspension and listing removal with moderation rules and add the remaining user
  suspension behavior.
