# Glossary

Terms used in code, stories and conversations. Features are in [MVP](../product/MVP.md);
the adoption flow is in [AdoptionPipeline](AdoptionPipeline.md).

## People
- **Visitor:** not logged in. Browses the catalog, views animal profiles, takes the Matchmaker quiz.
- **User:** registered user. The same account can be an owner and an applicant.
- **Username:** a user's handle, unique ignoring case and shown next to their name
  ("Ana Demo (@ana_demo)"). Names can repeat; usernames cannot.
- **Owner:** the user who published an animal.
- **Applicant:** a user who sent an adoption request for someone else's animal.
- **Administrator:** platform operator. Handles reports, suspends users, removes listings.

## Animals
- **Animal:** an animal published by its owner, with its profile (name, species, age, size,
  sex, district, description, photos) and compatibility profile.
- **Compatibility Profile:** who the animal can live with (children, dogs, cats) and what it
  needs (energy, space). Feeds the catalog filters and the Matchmaker.
- **Catalog:** the public list of published animals, with filters.
- **Unpublish:** the owner removes the animal from the catalog; its data is kept.
- **Republish:** the owner puts an unpublished animal back in the catalog. The requests
  closed by unpublishing stay closed.
- **Adoption Status:** Available, Reserved, Adopted, Unavailable (unpublished).

## Matchmaker
- **Matchmaker:** suggests animals from a lifestyle quiz.
- **Matchmaker Answers:** the seven quiz answers about a home, whoever gives them. A
  visitor's are kept only for the browser session and never saved.
- **Matchmaker Profile:** a user's saved quiz answers, including household (children, dogs,
  cats), and an optional district that puts nearby animals first among equal fits in a
  loose match. The district is never shown to others, and a visitor is not asked for one.
- **Compatibility Score:** how well an animal fits a set of Matchmaker Answers (a visitor's
  or a saved Matchmaker Profile), with the reasons.

## Adoption
- **Adoption Application:** an applicant's request to adopt one animal ("request" in the UI).
  Starts when the applicant sends it with a note.
- **Application Status:** Open, Accepted, Declined, Withdrawn, Closed, Adopted.
- **Profile Snapshot:** a copy of the applicant's Matchmaker answers, kept with the request
  so the owner sees what was declared when asking.
- **Conversation:** the chat of one application. Only the applicant and the owner take part.
  It opens when the application is accepted.
- **Request Card:** a one-tap request from the owner in the conversation (home photos,
  other pets' photos, propose a meeting).
- **Guidelines Panel:** suggested questions and safety tips next to the conversation. Advisory only.
- **Handover:** the moment the animal goes to the applicant. The adoption is complete when
  both sides confirm it.
- **Handover Checklist:** vaccination booklet, SIAC microchip transfer, food and habits notes,
  adoption terms.
- **Adoption Tracker:** the timeline of an application, built from its status changes.

## Platform
- **Notification:** tells a person that something happened to one of their requests (a
  request received, accepted or declined, a new message). Shown in the app, unread until
  opened; email is planned.
- **Report:** a complaint about a listing, a user or a message, handled by the Administrator.
