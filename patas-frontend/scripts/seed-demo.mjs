// Demo data through the real application: registers the demo users with Better-Auth,
// confirms their email addresses (US-45), exchanges each session for a JWT and
// publishes Diogo's sample animals through POST /animals. Safe to re-run: existing
// users sign in, existing animals are skipped.
// Needs the stack running, and BETTER_AUTH_SECRET when the app does not use Docker
// Compose's default. Usage: pnpm seed:demo
import assert from "node:assert/strict";

import { confirmAndSignIn, cookieOf } from "./confirmed-session.mjs";

const NEXT = process.env.NEXT_URL ?? "http://localhost:3000";
const API = process.env.FASTAPI_URL ?? "http://localhost:8000";
// Local demo only: never use these accounts outside a development database.
const PASSWORD = "demo-password-123";

const OWNERS = [
  {
    name: "Admin 1",
    email: "admin.demo@example.com",
    is_platform_admin: true,
    animals: [
    ],
  },
  {
    name: "Ana Demo",
    email: "ana.demo@example.com",
    animals: [
      {
        name: "Milo",
        species: "cat",
        age_in_months: 18,
        sex: "male",
        is_neutered: "yes",
        district: "porto",
        size: "small",
        activity_level: "moderate",
        space_requirement: "small",
        shedding: "moderate",
        grooming_needs: "moderate",
        behaves_well_with_children: "yes",
        behaves_well_with_dogs: "with_supervision",
        behaves_well_with_cats: "yes",
        behaves_well_with_other_animals: "with_supervision",
        training_needs: "low",
        tolerance_for_time_alone: "moderate",
        noise_level: "low",
        suitable_for_first_time_owners: "yes",
        special_care_notes: "Keep fresh water available.",
        other_details: "Enjoys sunny window spots and quiet play.",
      },
      {
        name: "Luna",
        species: "dog",
        age_in_months: 30,
        sex: "female",
        is_neutered: "yes",
        district: "porto",
        size: "medium",
        activity_level: "high",
        space_requirement: "medium",
        shedding: "moderate",
        grooming_needs: "low",
        behaves_well_with_children: "yes",
        behaves_well_with_dogs: "yes",
        behaves_well_with_cats: "with_supervision",
        behaves_well_with_other_animals: "with_supervision",
        training_needs: "moderate",
        tolerance_for_time_alone: "moderate",
        noise_level: "moderate",
        suitable_for_first_time_owners: "with_support",
        special_care_notes: "Needs daily walks and regular play.",
        other_details: "Friendly and food motivated.",
      },
    ],
  },
  {
    name: "Bruno Demo",
    email: "bruno.demo@example.com",
    animals: [
      {
        name: "Pipoca",
        species: "other",
        age_in_months: 8,
        sex: "female",
        is_neutered: "unknown",
        district: "lisboa",
        size: "small",
        activity_level: "moderate",
        space_requirement: "small",
        shedding: "low",
        grooming_needs: "low",
        behaves_well_with_children: "with_supervision",
        behaves_well_with_dogs: "unknown",
        behaves_well_with_cats: "unknown",
        behaves_well_with_other_animals: "yes",
        training_needs: "low",
        tolerance_for_time_alone: "low",
        noise_level: "low",
        suitable_for_first_time_owners: "with_support",
        special_care_notes: "Needs a secure enclosure and daily interaction.",
        other_details: "A curious small companion animal.",
      },
      {
        name: "Nina",
        species: "cat",
        age_in_months: null,
        sex: "female",
        is_neutered: "yes",
        district: "lisboa",
        size: "small",
        activity_level: "low",
        space_requirement: "small",
        shedding: "low",
        grooming_needs: "low",
        behaves_well_with_children: "with_supervision",
        behaves_well_with_dogs: "unknown",
        behaves_well_with_cats: "yes",
        behaves_well_with_other_animals: "unknown",
        training_needs: "low",
        tolerance_for_time_alone: "moderate",
        noise_level: "low",
        suitable_for_first_time_owners: "yes",
        special_care_notes: "Age is unknown; arrange a veterinary check-up.",
        other_details: "A calm indoor cat.",
      },
    ],
  },
  {
    name: "Carla Demo",
    email: "carla.demo@example.com",
    animals: [
      {
        name: "Bobby",
        species: "dog",
        age_in_months: 60,
        sex: "male",
        is_neutered: "no",
        district: "lisboa",
        size: "large",
        activity_level: "moderate",
        space_requirement: "large",
        shedding: "high",
        grooming_needs: "moderate",
        behaves_well_with_children: "yes",
        behaves_well_with_dogs: "with_supervision",
        behaves_well_with_cats: "no",
        behaves_well_with_other_animals: "with_supervision",
        training_needs: "moderate",
        tolerance_for_time_alone: "high",
        noise_level: "moderate",
        suitable_for_first_time_owners: "with_support",
        special_care_notes: "Use a lead on walks around unfamiliar animals.",
        other_details: "Loves long walks and settling in a quiet home.",
      },
      {
        name: "Cenoura",
        species: "other",
        age_in_months: 12,
        sex: "unknown",
        is_neutered: "unknown",
        district: "lisboa",
        size: "small",
        activity_level: "low",
        space_requirement: "small",
        shedding: "low",
        grooming_needs: "low",
        behaves_well_with_children: "with_supervision",
        behaves_well_with_dogs: "unknown",
        behaves_well_with_cats: "unknown",
        behaves_well_with_other_animals: "yes",
        training_needs: "low",
        tolerance_for_time_alone: "low",
        noise_level: "low",
        suitable_for_first_time_owners: "with_support",
        special_care_notes: "Provide suitable bedding and fresh vegetables.",
        other_details: "A gentle small companion animal.",
      },
    ],
  },
];

async function tokenFor(owner) {
  const post = async (path, body) => {
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(`${NEXT}/api/auth/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: NEXT },
        body: JSON.stringify(body),
      });
      if (response.status !== 429 || attempt === 5) {
        return response;
      }
      // Better-Auth allows 3 sign-in/sign-up requests per 10 s per IP in production.
      const seconds = Number(response.headers.get("x-retry-after") ?? 10);
      console.log(`rate limited by Better-Auth, waiting ${seconds}s`);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    }
  };
  const signIn = await post("sign-in/email", { email: owner.email, password: PASSWORD });
  let cookie;
  if (signIn.ok) {
    cookie = cookieOf(signIn);
  } else {
    // 403: registered but not confirmed yet. Otherwise the user does not exist.
    if (signIn.status !== 403) {
      const signUp = await post("sign-up/email", {
        name: owner.name,
        email: owner.email,
        password: PASSWORD,
      });
      assert.ok(signUp.ok, `could not sign up ${owner.email}: ${await signUp.text()}`);
    }
    cookie = await confirmAndSignIn(NEXT, owner.email);
  }
  const { token } = await (
    await fetch(`${NEXT}/api/auth/token`, { headers: { cookie } })
  ).json();
  return token;
}

for (const owner of OWNERS) {
  const token = await tokenFor(owner);
  const authorization = `Bearer ${token}`;
  if (owner.is_platform_admin) {
    // Creates the patas.users row, so make_admin.py can find the user by email.
    const response = await fetch(`${API}/me`, { headers: { authorization } });
    await expectStatus(response, 200, `GET /me for ${owner.email}`);
  }
  const animals = owner.animals ?? [];
  if (animals.length === 0) {
    continue;
  }
  // Their own list, not the catalog: the catalog is paged and hides unpublished ones.
  const mine = await (await fetch(`${API}/me/animals`, { headers: { authorization } })).json();
  for (const animal of animals) {
    if (mine.some((a) => a.name === animal.name)) {
      console.log(`skip ${animal.name} (already published by ${owner.email})`);
      continue;
    }
    const response = await fetch(`${API}/animals`, {
      method: "POST",
      headers: { authorization, "content-type": "application/json" },
      body: JSON.stringify(animal),
    });
    assert.equal(response.status, 201, `publish ${animal.name} failed: ${await response.text()}`);
    console.log(`published ${animal.name} for ${owner.email}`);
  }
}
console.log(`Demo users log in with password "${PASSWORD}".`);

export async function expectStatus(response, expectedStatus, label) {
  if (response.status === expectedStatus) {
    return;
  }
  const body = await response.text();
  throw new Error(`${label} failed (HTTP ${response.status}): ${body}`);
}
