# Stories in this increment

This iteration focused on completing the adoption communication and notification
experience (request timeline, conversations hub, live and email notifications,
notification management), extending platform moderation (report counts, request and
conversation moderation, user suspension, moderation outcome notifications), and
final polish for shipping.

## Adoption flow and communication

| Story | Issue | Acceptance tests | ADR | Status |
| :-- | :-- | :-- | :-- | :-- |
| See the timeline of a request | [US-26](https://github.com/MESW-LES-2627/les-project-group-3/issues/118) | [AT-43](https://github.com/MESW-LES-2627/les-project-group-3/issues/191) | [0047](../../architecture/adr/0047-request-timeline.md) | Done |
| See all my conversations in one place | [US-43](https://github.com/MESW-LES-2627/les-project-group-3/issues/172) | [AT-39](https://github.com/MESW-LES-2627/les-project-group-3/issues/177) | [0040](../../architecture/adr/0040-messages-page-and-header-menu.md) | Done |
| Organize the site header | [Task #175](https://github.com/MESW-LES-2627/les-project-group-3/issues/175) | - | [0040](../../architecture/adr/0040-messages-page-and-header-menu.md) | Done |
| Ask the adopter for something with one tap | [US-23](https://github.com/MESW-LES-2627/les-project-group-3/issues/115) | [AT-44](https://github.com/MESW-LES-2627/les-project-group-3/issues/194) | - | In progress ([PR #195](https://github.com/MESW-LES-2627/les-project-group-3/pull/195)) |

## Notifications and account

| Story | Issue | Acceptance tests | ADR | Status |
| :-- | :-- | :-- | :-- | :-- |
| Get emails about my requests | [US-33](https://github.com/MESW-LES-2627/les-project-group-3/issues/125) | [AT-28](https://github.com/MESW-LES-2627/les-project-group-3/issues/134) | [0043](../../architecture/adr/0043-emails-about-my-requests.md) | Done |
| See new notifications as they happen | [US-39](https://github.com/MESW-LES-2627/les-project-group-3/issues/155) | [AT-40](https://github.com/MESW-LES-2627/les-project-group-3/issues/178) | [0041](../../architecture/adr/0041-live-notifications.md) | Done |
| Be told when a request ends without me acting | [US-40](https://github.com/MESW-LES-2627/les-project-group-3/issues/157) | [AT-38](https://github.com/MESW-LES-2627/les-project-group-3/issues/156) | [0045](../../architecture/adr/0045-notifications-when-a-request-ends.md) | Done |
| Be told when the other side confirms the handover | [US-41](https://github.com/MESW-LES-2627/les-project-group-3/issues/158) | [AT-38](https://github.com/MESW-LES-2627/les-project-group-3/issues/156) | [0045](../../architecture/adr/0045-notifications-when-a-request-ends.md) | Done |
| Manage my notifications | [US-42](https://github.com/MESW-LES-2627/les-project-group-3/issues/159) | [AT-42](https://github.com/MESW-LES-2627/les-project-group-3/issues/185) | [0044](../../architecture/adr/0044-manage-my-notifications.md) | Done |
| Confirm my email address when I sign up | [US-45](https://github.com/MESW-LES-2627/les-project-group-3/issues/174) | - | - | In progress ([PR #189](https://github.com/MESW-LES-2627/les-project-group-3/pull/189)) |

## Moderation

| Story | Issue | Acceptance tests | ADR | Status |
| :-- | :-- | :-- | :-- | :-- |
| See a user's report count as an administrator | [US-46](https://github.com/MESW-LES-2627/les-project-group-3/issues/181) | [AT-41](https://github.com/MESW-LES-2627/les-project-group-3/issues/183) | [0042](../../architecture/adr/0042-admin-user-report-counts.md) | Done |
| Dismiss or resolve request and conversation reports as an administrator | [US-47](https://github.com/MESW-LES-2627/les-project-group-3/issues/182) | [AT-41](https://github.com/MESW-LES-2627/les-project-group-3/issues/183) | [0042](../../architecture/adr/0042-admin-request-and-conversation-moderation.md) | Done |
| Suspend a user | [US-36](https://github.com/MESW-LES-2627/les-project-group-3/issues/128) | [AT-32](https://github.com/MESW-LES-2627/les-project-group-3/issues/138) | [0046](../../architecture/adr/0046-admin-user-suspension.md) | Done |
| Be told the outcome of moderation | [US-44](https://github.com/MESW-LES-2627/les-project-group-3/issues/173) | `test_us_44_moderation_outcome_notifications.py` | [0048](../../architecture/adr/0048-moderation-outcome-notifications.md) | In progress |

## Quality and technical tasks

| Task | Issue | Acceptance tests | ADR | Status |
| :-- | :-- | :-- | :-- | :-- |
| Keep frontend and backend status names in sync | [Task #111](https://github.com/MESW-LES-2627/les-project-group-3/issues/111) | - | - | In progress ([PR #193](https://github.com/MESW-LES-2627/les-project-group-3/pull/193)) |
| Responsive layout and basic accessibility | [Task #112](https://github.com/MESW-LES-2627/les-project-group-3/issues/112) | - | - | Open |
| Limit requests to public endpoints | [Task #110](https://github.com/MESW-LES-2627/les-project-group-3/issues/110) | - | - | Open |
