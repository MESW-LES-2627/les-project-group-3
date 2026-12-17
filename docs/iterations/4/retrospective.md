# Retrospective

Every heading is about **how we worked**: the product itself is reviewed in the iteration
review, not here. The numbers come from the board (*Patas – Team C*, Points field,
milestone *Iteration 4 · Ship*) on 17 December 2026.

> **Pending team agreement.** The actions under "What we'll do differently" are
> proposals until the team confirms them in the pull request that brings this version.

### What we did well

- **The work was spread more evenly.** In iteration 3 the points per person went from 9
  to 19, and one person could not finish what they had. This time the points per person
  went from 11 to 16.
- **We kept the scope realistic.** We planned only the stories left to complete the core
  journey (adoption, conversation, notifications, moderation), and did not pull new
  ideas into the iteration halfway through.
- **We delivered earlier.** Most stories were merged into `staging` before the last week,
  which left room for integration checks, review and fixes at the end.

### What we'll do differently

Each action says **how** we would do it, so we can tell whether it was done.

- **Reviews piled up at the end.** On 17 December four pull requests (#189, #193, #195,
  #196) were still waiting for a reviewer, and all 14 points of one lane were among them.
  *How:* the author names a reviewer when opening the pull request, and the reviewer
  answers within one working day. At the stand-up, any pull request older than two days
  goes first.
- **Shared numbers collided.** Three pull requests each added an "ADR 0048", and one had
  to be renumbered on the day of the merge. *How:* the ADR and migration numbers are
  checked against `staging` right before merging, not when the branch is created, and
  the person merging fixes a clash before pressing the button.
- **Some estimates missed the review work.** US-45 (3 points) went through four rounds
  of fixes found in review (listed in #189, Definition of Done item 10), so it took far
  longer than a 3-point story. *How:* at planning, a story that touches security or authentication
  gets one Fibonacci step more. At the end of the iteration we compare the points with
  the work each story actually took and note the biggest misses here.

### Puzzles

- **How do we estimate work whose cost is in review, not in writing the code?** Our
  points measure how big a story is, but the slowest stories were the ones with several
  review rounds. Should review rounds count in the estimate, or should a story be
  split once a review finds a design problem?
- **How do we keep reviews spread across the team?** Each pull request needs a teammate
  other than the author to approve it. Of the 14 reviewed pull requests of this
  iteration, one person approved 9, one teammate approved none, and 4 more were merged
  with no review recorded. Should reviewers be assigned in turn instead of picked by
  whoever is free, and should a rule stop a merge without an approval?
- **Who decides when a polish item enters the iteration?** Quality-of-life changes kept
  coming up during the iteration, and they were decided by whoever was working on that
  page. We need a rule for when such an item goes to the backlog instead, and who decides.
