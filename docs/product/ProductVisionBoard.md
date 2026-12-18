# Patas: Product Vision Board

**Who we are.** Patas is run as an animal protection **non-profit**: success is counted in
animals that find a lasting home, not in revenue. The platform is free for adopters and for
people rehoming an animal, and it is funded by donations, grants and partnerships.

**Horizon.** The vision is the product's long-term direction, beyond any single release or
channel. The MVP (the web platform built in iterations 1 to 4) is its first step. Its scope
is in the [MVP specification](MVP.md), and the long-term ideas behind each pillar are kept in
the [long-term vision](../archive/Vision.md).

> **Pending team agreement** (`AGENTS.md` §6). The non-profit framing, the vision statement
> and the targets under Business Goals are proposals written after the iteration 3 review.
> The team confirms or changes them in the pull request that brings this version.

## Vision

**Every animal that needs a home finds a family that fits it, and every adoption is
responsible and lasting.**

## Target Group

- **Adopters:** people and families looking for an animal that fits their home and routine.
- **People rehoming an animal:** individuals who can no longer keep an animal, or who found
  one, and want it to go to a good home.
- **Animal protection associations and municipal shelters:** they hold most of the animals
  waiting for a home, and they manage requests, volunteers and donations by hand today.
- **Volunteers, foster families and donors:** people who want to help without adopting.

## Needs

1. **Adopters** need to find an animal that fits their home, trust what they read about
   it, and always know where their request stands.
2. **People rehoming an animal** need to reach suitable adopters, talk to them safely, and
   be sure the animal is going to a good home.
3. **Associations and shelters** need fewer unsuitable applications, one place for their
   conversations, and less manual work for every adoption.
4. **Everyone involved** needs a process they can trust: private communication, clear
   status, and moderation when someone breaks the rules.

## Product

The web platform is the first channel. The product is the service around it:

1. **Find a fit:** a public catalog and a lifestyle Matchmaker that explains why an animal
   fits a home or does not. *Delivered in the MVP.*
2. **Adopt responsibly:** a request, a private conversation, guidelines, a handover
   checklist and an Adoption Tracker, from the first message to both sides confirming the
   handover. *Delivered in the MVP.*
3. **Trust and safety:** reports, moderation, user suspension and confirmed email
   addresses. *Delivered in the MVP.*
4. **Reach people where they are:** mobile apps with push notifications, and a public
   page each association can share. *Next.*
5. **Work with associations and shelters:** association accounts with their own team and
   back-office, so they can manage many animals at once. *Next.*
6. **More ways to help:** temporary fostering and Foster-to-Adopt, volunteering
   (walks, socialisation, vet trips) and donation wishlists. *Later.*

## Business Goals

As a non-profit, Patas measures its impact on animals and its cost per adoption. The
targets are for the **first year in operation** after the MVP, in one pilot region.

1. **More animals adopted:** 500 adoptions confirmed through the platform (both sides
   confirmed the handover).
2. **Faster adoptions:** the median time from an animal's publication to its handover is
   under 30 days.
3. **Lasting adoptions:** fewer than 5 % of adoptions are returned in the first six
   months (asked in a follow-up message at six months).
4. **Associations on board:** 20 partner associations or shelters publish their animals
   on Patas.
5. **Sustainable:** running costs (hosting, email, storage) are covered by donations and
   grants, at under 2 EUR per adoption.

### For this release (the MVP)

The MVP has no real users yet, so these goals cannot be measured yet. Instead it
shows that the core journey works and can be measured later:

1. **The complete journey works:** from finding an animal to a confirmed handover,
   checked by automated acceptance tests in CI (see
   [ACCEPTANCE_TESTS.md](../process/ACCEPTANCE_TESTS.md), AT-23).
2. **No request is left in the dark:** every status change notifies the applicant in
   the app, and a received, accepted or declined request or a new message also sends
   an email.
3. **The goals above can be measured:** publication, request, adoption and handover
   times are stored, so goals 1 and 2 can be read from the data once Patas runs.
4. **Anyone can run it:** the MVP starts with Docker alone and is deployed to staging
   and production by CI.

## Non-goals for the MVP

These are left for later steps of the vision, not ruled out:

- Association accounts and verification, mobile apps.
- Fostering or Foster-to-Adopt, volunteer scheduling and donation wishlists.
- Legal adoption contracts and veterinary records.
- Following up adoptions after the handover (needed to measure returns).
