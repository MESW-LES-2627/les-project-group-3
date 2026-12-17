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

### After the iteration 3 review

The review pointed out two things: this retrospective says we would estimate and
distribute the work differently without saying **how**, and its puzzles are about the
product rather than about how we work. The product questions above went to the backlog
(US-33, US-42 and US-44 answered them in iteration 4). This section adds what was
missing. It is pending team agreement, like the rest of the actions.

**How we change estimation and distribution.** The numbers come from the board (Points
field, milestone *Iteration 3 · Harden*): the points per person went from 9 to 19.

- *Distribution:* before the iteration starts, the points per person are added up on the
  board, and no one starts with more than about a quarter of the iteration's points plus
  one story. Work is grouped by area (one lane per person), so nobody waits on someone
  else's code.
- *Estimation:* a story that is not yet split into acceptance tests is not estimated.
  It is split first, which is what went wrong with the administration stories.
- *Checking it:* at the end of each iteration we compare each person's points and the
  points delivered with what was planned, and write the difference in the next
  retrospective. Iteration 4 went from 11 to 16 points per person.

**Puzzles about how we work**

- **How do we split a story when its scope only shows up once the work starts?** The
  administration stories grew once implementation began. Is a short spike before
  estimating worth its cost?
- **What do Fibonacci points mean for us?** The same number of points took very
  different times for different people. Should points measure size only, with each
  person's capacity planned apart?
- **How do we hand over work in the middle of an iteration?** When someone has too much,
  who takes what, and how is that recorded on the board?
