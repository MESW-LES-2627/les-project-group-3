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
- **Almost every merge had an approval.** Of the 13 pull requests merged into `staging`
  from #176 to #196, 12 carry a teammate's approval on GitHub. #193 was merged without one.

### What we'll do differently

Each action says **how** we would do it, so we can tell whether it was done.

- **Merges piled up at the end.** Only 4 of those 13 pull requests were merged before
  14 December. The other 9 went in from 14 to 17 December, four of them (#189, #193, #195,
  #196) on 17 December alone.
  *How:* the author names a reviewer when opening the pull request, and the reviewer
  answers within one working day. At the stand-up, any pull request older than two days
  goes first.
- **Shared numbers collided.** Three pull requests each added an "ADR 0048", and one had
  to be renumbered on the day of the merge. *How:* the ADR and migration numbers are
  checked against `staging` right before merging, not when the branch is created, and
  the person merging fixes a clash before pressing the button.
- **Some estimates missed the checking work.** US-45 (3 points) needed four fixes of
  errors the author caught in the AI's code while developing (listed in #189, Definition
  of Done item 10), so it took far longer than a 3-point story. *How:* at planning, a story that touches security or authentication
  gets one Fibonacci step more. At the end of the iteration we compare the points with
  the work each story actually took and note the biggest misses here.

### Puzzles

- **How do we estimate work whose cost is in checking, not in writing the code?** Our
  points measure how big a story is, but the slowest stories were the ones where the
  generated code had to be checked and fixed several times. Should that checking count
  in the estimate, or should a story be split once it finds a design problem?
- **How do we keep reviews spread across the team?** Each pull request needs a teammate
  other than the author to approve it. Of those 13 pull requests, one person approved
  7, the other three teammates approved 3, 1 and 1, and one had no approval. Should
  reviewers be assigned in turn instead of picked by whoever is free, and should a rule
  stop a merge without an approval?
- **Who decides when a polish item enters the iteration?** Quality-of-life changes kept
  coming up during the iteration, and they were decided by whoever was working on that
  page. We need a rule for when such an item goes to the backlog instead, and who decides.
