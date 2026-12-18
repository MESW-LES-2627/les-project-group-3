# Acceptance tests and their code

> **Document:** Where each acceptance test (AT) of the board is automated
> **Context:** MESW, Software Engineering Laboratory (2026/27)
> **Product:** Patas, Collaborative Animal Welfare Platform

Every AT on the board is an issue with the label `acceptance test`. This table links each
one to the code that runs it. Each AT issue also ends with an **Automated test** line that
points to the same file.

All of these tests run in CI on every pull request to `staging` and `main`
([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)):

* **Backend:** `patas-backend/tests/acceptance` and `tests/integration` run in the
  *Backend Quality Gate* job (`uv run pytest tests/acceptance`, `tests/integration`).
* **Frontend:** `patas-frontend/tests` runs in the *Frontend Quality Gate* job
  (`pnpm run test:coverage`).

A red test fails the job, and the job is a required check, so the PR cannot merge. How to
run them locally is in [TESTING.md](TESTING.md).

**Coverage** says how much of the AT the code checks:

* **Full:** every bullet of the AT is checked by the code.
* **Full (other suite):** every bullet is checked, by tests written before the
  one-file-per-AT convention (iteration 1). They carry the AT number in their name or a
  comment.
* **Partial:** the bullets left out are about what the page looks like or where a click
  goes. A teammate checks them by hand, as the AT's "Done when" says.

| AT | Issue | Covers | Automated test | Coverage |
| :-- | :-- | :-- | :-- | :-- |
| AT-01 Publish a fully described animal | [#25](https://github.com/MESW-LES-2627/les-project-group-3/issues/25) | US-01, US-07 | [`test_animals_endpoint.py`](../../patas-backend/tests/integration/api/test_animals_endpoint.py): `test_animal_profile_fields_are_saved_and_listed`, `test_animal_profile_fields_are_optional` | Full (other suite) |
| AT-02 Invalid data is rejected on publish | [#26](https://github.com/MESW-LES-2627/les-project-group-3/issues/26) | US-01, US-07 | [`test_animals_endpoint.py`](../../patas-backend/tests/integration/api/test_animals_endpoint.py): `test_invalid_animal_is_rejected_and_nothing_is_stored`, `test_acceptance_test_an_invalid_edit_is_rejected_and_rex_is_unchanged` | Full (other suite) |
| AT-03 Edits show up in the profile and the filters | [#27](https://github.com/MESW-LES-2627/les-project-group-3/issues/27) | US-02, US-03, US-06 | [`test_animals_endpoint.py`](../../patas-backend/tests/integration/api/test_animals_endpoint.py): `test_acceptance_test_ana_edits_rex_and_his_page_and_the_filters_show_it` | Full (other suite) |
| AT-04 Only the owner manages an animal | [#28](https://github.com/MESW-LES-2627/les-project-group-3/issues/28) | US-03, US-04, US-05 | [`test_animals_endpoint.py`](../../patas-backend/tests/integration/api/test_animals_endpoint.py): `test_acceptance_test_bruno_cannot_edit_rex`, `test_acceptance_test_visitor_cannot_edit_rex`, `test_acceptance_test_bruno_cannot_unpublish_rex`, `test_acceptance_test_ana_sees_rex_and_mia_but_not_bolt`, `test_acceptance_test_visitor_cannot_unpublish_rex_or_view_my_animals` | Full (other suite) |
| AT-05 An unpublished animal disappears from public view | [#29](https://github.com/MESW-LES-2627/les-project-group-3/issues/29) | US-02, US-04, US-05, US-06 | [`test_animals_endpoint.py`](../../patas-backend/tests/integration/api/test_animals_endpoint.py): `test_acceptance_test_unpublish_flow_catalog_and_detail`, `test_acceptance_test_visitor_cannot_unpublish_rex_or_view_my_animals` | Full (other suite) |
| AT-06 Catalog filters combine | [#30](https://github.com/MESW-LES-2627/les-project-group-3/issues/30) | US-06 | [`test_animals_endpoint.py`](../../patas-backend/tests/integration/api/test_animals_endpoint.py): `test_acceptance_test_catalog_filters_combine` | Full (other suite) |
| AT-07 Save and update my Matchmaker profile | [#31](https://github.com/MESW-LES-2627/les-project-group-3/issues/31) | US-08 | [`test_at_07_save_and_update_matchmaker_profile.py`](../../patas-backend/tests/acceptance/test_at_07_save_and_update_matchmaker_profile.py) | Full |
| AT-08 The Matchmaker profile is private | [#32](https://github.com/MESW-LES-2627/les-project-group-3/issues/32) | US-08 | [`test_at_08_matchmaker_profile_is_private.py`](../../patas-backend/tests/acceptance/test_at_08_matchmaker_profile_is_private.py) | Full |
| AT-09 Change my display name | [#33](https://github.com/MESW-LES-2627/les-project-group-3/issues/33) | US-02, US-09 | [`test_animals_endpoint.py`](../../patas-backend/tests/integration/api/test_animals_endpoint.py): `test_acceptance_test_at_09_changing_name_updates_animal_publisher_display`; [`test_me_endpoint.py`](../../patas-backend/tests/integration/api/test_me_endpoint.py): `test_patch_me_rejects_blank_name_and_leaves_name_unchanged` | Partial: a visitor being sent to the login page is checked by hand |
| AT-10 The animal page shows my fit and why | [#40](https://github.com/MESW-LES-2627/les-project-group-3/issues/40) | US-10 | [`test_at_10_animal_page_shows_fit_and_why.py`](../../patas-backend/tests/acceptance/test_at_10_animal_page_shows_fit_and_why.py) | Full |
| AT-11 I can choose how strict the match is | [#41](https://github.com/MESW-LES-2627/les-project-group-3/issues/41) | US-10 | [`test_at_11_choose_how_strict_the_match_is.py`](../../patas-backend/tests/acceptance/test_at_11_choose_how_strict_the_match_is.py) | Full |
| AT-12 Browsing the catalog by best match | [#48](https://github.com/MESW-LES-2627/les-project-group-3/issues/48) | US-11 | None. The issue was closed as *not planned* (created by mistake); US-11 is tested by AT-14 and AT-15 | Not planned |
| AT-13 Photos show on the animal's page and card | [#67](https://github.com/MESW-LES-2627/les-project-group-3/issues/67) | US-13 | [`test_animal_photos_endpoint.py`](../../patas-backend/tests/integration/api/test_animal_photos_endpoint.py) (upload limits, own photos only); [`test_at_34_photos_show_wherever_the_animal_is_listed.py`](../../patas-backend/tests/acceptance/test_at_34_photos_show_wherever_the_animal_is_listed.py) (first photo on cards, none without photos) | Partial: the placeholder and the card opening the page are checked by hand |
| AT-14 Browsing shows the best fit first | [#68](https://github.com/MESW-LES-2627/les-project-group-3/issues/68) | US-11 | [`test_at_14_browsing_shows_best_fit_first.py`](../../patas-backend/tests/acceptance/test_at_14_browsing_shows_best_fit_first.py) | Full |
| AT-15 A passed animal stays hidden and a saved one is listed | [#69](https://github.com/MESW-LES-2627/les-project-group-3/issues/69) | US-11 | [`test_at_15_passed_and_saved_animals.py`](../../patas-backend/tests/acceptance/test_at_15_passed_and_saved_animals.py) | Full |
| AT-16 Send a request to adopt | [#70](https://github.com/MESW-LES-2627/les-project-group-3/issues/70) | US-14 | [`test_at_16_send_a_request_to_adopt.py`](../../patas-backend/tests/acceptance/test_at_16_send_a_request_to_adopt.py) | Full |
| AT-17 The owner accepts one request and the animal is reserved | [#71](https://github.com/MESW-LES-2627/les-project-group-3/issues/71) | US-15, US-16 | [`test_at_17_owner_sees_received_requests.py`](../../patas-backend/tests/acceptance/test_at_17_owner_sees_received_requests.py) | Full |
| AT-18 The owner declines a request | [#72](https://github.com/MESW-LES-2627/les-project-group-3/issues/72) | US-16 | [`test_at_18_owner_declines_a_request.py`](../../patas-backend/tests/acceptance/test_at_18_owner_declines_a_request.py) | Full |
| AT-19 The applicant sees the answers and withdraws | [#73](https://github.com/MESW-LES-2627/les-project-group-3/issues/73) | US-17 | [`test_at_19_sees_answers_and_withdraws.py`](../../patas-backend/tests/acceptance/test_at_19_sees_answers_and_withdraws.py) | Full |
| AT-20 Both sides confirm and the animal is adopted | [#74](https://github.com/MESW-LES-2627/les-project-group-3/issues/74) | US-18 | [`test_at_20_both_sides_confirm_handover.py`](../../patas-backend/tests/acceptance/test_at_20_both_sides_confirm_handover.py) | Full |
| AT-21 Unpublishing closes the requests | [#75](https://github.com/MESW-LES-2627/les-project-group-3/issues/75) | US-19 | [`test_at_21_unpublish_closes_requests.py`](../../patas-backend/tests/acceptance/test_at_21_unpublish_closes_requests.py) | Full |
| AT-22 Usernames are unique | [#76](https://github.com/MESW-LES-2627/les-project-group-3/issues/76) | US-20 | [`test_at_22_usernames_are_unique.py`](../../patas-backend/tests/acceptance/test_at_22_usernames_are_unique.py) | Full |
| AT-23 The full adoption journey | [#77](https://github.com/MESW-LES-2627/les-project-group-3/issues/77) | US-14 to US-18 | [`test_at_23_the_full_adoption_journey.py`](../../patas-backend/tests/acceptance/test_at_23_the_full_adoption_journey.py) | Full |
| AT-24 Only the owner and the accepted applicant can chat | [#130](https://github.com/MESW-LES-2627/les-project-group-3/issues/130) | US-21 | [`test_at_24_only_the_two_sides_can_chat.py`](../../patas-backend/tests/acceptance/test_at_24_only_the_two_sides_can_chat.py) | Full |
| AT-25 Photos and PDFs in the conversation stay private | [#131](https://github.com/MESW-LES-2627/les-project-group-3/issues/131) | US-22 | [`test_at_25_files_in_the_conversation_stay_private.py`](../../patas-backend/tests/acceptance/test_at_25_files_in_the_conversation_stay_private.py) | Full |
| AT-26 The conversation guides the handover | [#132](https://github.com/MESW-LES-2627/les-project-group-3/issues/132) | US-24, US-25 | [`test_at_26_the_conversation_guides_the_handover.py`](../../patas-backend/tests/acceptance/test_at_26_the_conversation_guides_the_handover.py); frontend [`adoption-guidelines.test.ts`](../../patas-frontend/tests/unit/lib/adoption-guidelines.test.ts), [`handover-checklist.test.ts`](../../patas-frontend/tests/unit/lib/handover-checklist.test.ts) | Full |
| AT-27 Reset a forgotten password | [#133](https://github.com/MESW-LES-2627/les-project-group-3/issues/133) | US-27 | [`test_at_27_reset_a_forgotten_password.test.ts`](../../patas-frontend/tests/acceptance/test_at_27_reset_a_forgotten_password.test.ts) | Full |
| AT-28 Emails arrive when a request changes | [#134](https://github.com/MESW-LES-2627/les-project-group-3/issues/134) | US-33 | [`test_at_28_emails_about_my_requests.py`](../../patas-backend/tests/acceptance/test_at_28_emails_about_my_requests.py) | Full |
| AT-29 The owner sees who is asking | [#135](https://github.com/MESW-LES-2627/les-project-group-3/issues/135) | US-28 | [`test_at_29_owner_sees_who_is_asking.py`](../../patas-backend/tests/acceptance/test_at_29_owner_sees_who_is_asking.py) | Full |
| AT-30 Report something that breaks the rules | [#136](https://github.com/MESW-LES-2627/les-project-group-3/issues/136) | US-34 | [`test_report_endpoint.py`](../../patas-backend/tests/integration/reports/test_report_endpoint.py): `test_reporting_requires_authentication_and_exactly_one_target`, `test_reports_animals_and_active_duplicate_is_conflict`, `test_requests_and_chats_are_reportable_only_by_participants` | Partial: reporting a user is not built (a report targets an animal, a request or a conversation) |
| AT-31 An administrator handles reports and removes a listing | [#137](https://github.com/MESW-LES-2627/les-project-group-3/issues/137) | US-35, US-37 | [`test_at_31_admin_handles_reports_and_removes_a_listing.py`](../../patas-backend/tests/acceptance/test_at_31_admin_handles_reports_and_removes_a_listing.py) | Full |
| AT-32 A suspended user cannot use the platform | [#138](https://github.com/MESW-LES-2627/les-project-group-3/issues/138) | US-36 | [`test_at_32_suspended_user_cannot_use_platform.py`](../../patas-backend/tests/acceptance/test_at_32_suspended_user_cannot_use_platform.py); frontend [`test_at_32_suspended_user_login.test.ts`](../../patas-frontend/tests/acceptance/test_at_32_suspended_user_login.test.ts) | Full |
| AT-33 Nearby animals come first in a loose match | [#139](https://github.com/MESW-LES-2627/les-project-group-3/issues/139) | US-29 | [`test_at_33_nearby_animals_come_first_in_a_loose_match.py`](../../patas-backend/tests/acceptance/test_at_33_nearby_animals_come_first_in_a_loose_match.py) | Full |
| AT-34 Photos show wherever the animal is listed | [#140](https://github.com/MESW-LES-2627/les-project-group-3/issues/140) | US-30 | [`test_at_34_photos_show_wherever_the_animal_is_listed.py`](../../patas-backend/tests/acceptance/test_at_34_photos_show_wherever_the_animal_is_listed.py) | Full |
| AT-35 A visitor sees their fit without an account | [#141](https://github.com/MESW-LES-2627/les-project-group-3/issues/141) | US-31 | [`test_at_35_a_visitor_sees_the_fit_without_an_account.py`](../../patas-backend/tests/acceptance/test_at_35_a_visitor_sees_the_fit_without_an_account.py); frontend [`visitor-answers.test.ts`](../../patas-frontend/tests/unit/lib/visitor-answers.test.ts) | Full |
| AT-36 Notifications show what changed | [#142](https://github.com/MESW-LES-2627/les-project-group-3/issues/142) | US-32 | [`test_at_36_notifications_about_my_requests.py`](../../patas-backend/tests/acceptance/test_at_36_notifications_about_my_requests.py) | Full |
| AT-37 Each side keeps its own private log | (no issue) | US-38 | [`test_at_37_each_side_keeps_its_own_private_log.py`](../../patas-backend/tests/acceptance/test_at_37_each_side_keeps_its_own_private_log.py) | Full |
| AT-38 Notifications tell when a request ends | [#156](https://github.com/MESW-LES-2627/les-project-group-3/issues/156) | US-40 | [`test_at_38_notifications_tell_when_a_request_ends.py`](../../patas-backend/tests/acceptance/test_at_38_notifications_tell_when_a_request_ends.py); [`test_us_40_told_when_a_request_ends.py`](../../patas-backend/tests/integration/notifications/test_us_40_told_when_a_request_ends.py) | Full |
| AT-39 All my conversations in one place | [#177](https://github.com/MESW-LES-2627/les-project-group-3/issues/177) | US-43 | [`test_at_39_all_my_conversations_in_one_place.py`](../../patas-backend/tests/acceptance/test_at_39_all_my_conversations_in_one_place.py) | Full |
| AT-40 Notifications arrive as they happen | [#178](https://github.com/MESW-LES-2627/les-project-group-3/issues/178) | US-39 | [`test_at_40_notifications_as_they_happen.py`](../../patas-backend/tests/acceptance/test_at_40_notifications_as_they_happen.py) | Full |
| AT-41 An administrator handles request and conversation reports | [#183](https://github.com/MESW-LES-2627/les-project-group-3/issues/183) | US-46, US-47 | [`test_at_41_admin_handles_request_and_conversation_reports.py`](../../patas-backend/tests/acceptance/test_at_41_admin_handles_request_and_conversation_reports.py); report counts in [`test_report_endpoint.py`](../../patas-backend/tests/integration/reports/test_report_endpoint.py): `test_admin_user_report_counts_require_platform_admin`, `test_admin_user_report_counts_across_targets_and_details` | Full |
| AT-42 Clear my notifications without opening them | [#185](https://github.com/MESW-LES-2627/les-project-group-3/issues/185) | US-42 | [`test_at_42_clear_my_notifications.py`](../../patas-backend/tests/acceptance/test_at_42_clear_my_notifications.py) | Full |
| AT-43 Both sides see the timeline of a request | [#191](https://github.com/MESW-LES-2627/les-project-group-3/issues/191) | US-26 | [`test_at_43_both_sides_see_the_timeline_of_a_request.py`](../../patas-backend/tests/acceptance/test_at_43_both_sides_see_the_timeline_of_a_request.py) | Full |
| AT-44 Owner asks the adopter with one tap | [#194](https://github.com/MESW-LES-2627/les-project-group-3/issues/194) | US-23 | `patas-backend/tests/acceptance/test_at_44_owner_quick_requests.py`, arriving with PR [#195](https://github.com/MESW-LES-2627/les-project-group-3/pull/195) | Full once #195 merges |

## Stories tested without an AT issue

| Story | Automated test |
| :-- | :-- |
| US-41 Told when the other side confirms | [`test_us_41_told_when_the_other_side_confirms.py`](../../patas-backend/tests/integration/notifications/test_us_41_told_when_the_other_side_confirms.py) |
| US-44 Be told the outcome of moderation (#173) | [`test_us_44_moderation_outcome_notifications.py`](../../patas-backend/tests/acceptance/test_us_44_moderation_outcome_notifications.py) |
| US-45 Confirm my email address (#174) | [`test_us_45_confirm_my_email_address.test.ts`](../../patas-frontend/tests/acceptance/test_us_45_confirm_my_email_address.test.ts) |

## When adding an AT

1. Name the file `test_at_NN_<what_it_checks>` in the backend or frontend
   `tests/acceptance` folder. Start its docstring with `AT-NN (#issue): <title>`.
2. Add a row to this table.
3. End the AT issue with `**Automated test:** <link to the file>`.
