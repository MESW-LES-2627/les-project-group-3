"use client";

import { ImagePlus, X } from "lucide-react";
import Image from "next/image";
import {
  startTransition,
  useActionState,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { buttonClass } from "@/components/ui/button-class";
import { FormSection } from "@/components/ui/form-section";
import {
  ACTIVITY_OPTIONS,
  ANIMAL_SEX_OPTIONS,
  COMPATIBILITY_OPTIONS,
  DISTRICT_OPTIONS,
  FIRST_TIME_OWNER_OPTIONS,
  GROOMING_OPTIONS,
  NOISE_OPTIONS,
  NEUTERED_OPTIONS,
  OPTIONAL_ANIMAL_FIELDS,
  SHEDDING_OPTIONS,
  SIZE_OPTIONS,
  SPACE_OPTIONS,
  SPECIES_OPTIONS,
  TIME_ALONE_OPTIONS,
  TRAINING_OPTIONS,
} from "@/lib/animal-profile";
import {
  formValues,
  MAX_PHOTOS,
  photosToUpload,
  type AnimalDescription,
  type AnimalFormState,
} from "@/lib/animal-form";
import type { Option } from "@/lib/matchmaker-profile";

import { OptionCardGroup } from "@/components/matchmaker/option-card-group";

const initialState: AnimalFormState = { error: null };

function countDetails(values: Record<string, string>) {
  return OPTIONAL_ANIMAL_FIELDS.filter(
    (name) => (values[name] ?? "").trim() !== "",
  ).length;
}

function TextField({
  label,
  name,
  type = "text",
  placeholder,
  min,
  maxLength,
  multiline = false,
  defaultValue,
}: {
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  min?: number;
  maxLength?: number;
  multiline?: boolean;
  defaultValue?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-lg font-bold leading-tight">
      {label}
      {multiline ? (
        <textarea
          name={name}
          rows={3}
          maxLength={maxLength}
          placeholder={placeholder}
          defaultValue={defaultValue}
          className="field"
        />
      ) : (
        <input
          name={name}
          type={type}
          min={min}
          maxLength={maxLength}
          placeholder={placeholder}
          defaultValue={defaultValue}
          required={name === "name"}
          className="field"
        />
      )}
    </label>
  );
}

type AnimalFormProps = {
  action: (
    previous: AnimalFormState,
    form: FormData,
  ) => Promise<AnimalFormState>;
  initial?: AnimalDescription;
  submitLabel: string;
  pendingLabel: string;
};

// Counts visits: Next keeps a visited page mounted but hidden, and hiding and
// showing it again run this effect's cleanup and setup.
function useVisit() {
  const [visit, setVisit] = useState(0);
  const hidden = useRef(false);
  const hiding = useRef<ReturnType<typeof setTimeout>>(undefined);
  useLayoutEffect(() => {
    // StrictMode and Fast Refresh re-run the effect at once; that is not a visit.
    clearTimeout(hiding.current);
    if (hidden.current) {
      hidden.current = false;
      setVisit((count) => count + 1);
    }
    return () => {
      hiding.current = setTimeout(() => {
        hidden.current = true;
      });
    };
  }, []);
  return visit;
}

export function AnimalForm(props: AnimalFormProps) {
  // A new key per visit restarts the form from the saved description.
  const visit = useVisit();
  return <DescriptionForm key={visit} {...props} />;
}

function DescriptionForm({
  action,
  initial,
  submitLabel,
  pendingLabel,
}: AnimalFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const values = initial ? formValues(initial) : {};
  const [answers, setAnswers] = useState<Record<string, string>>(values);
  const [answered, setAnswered] = useState(() => countDetails(values));
  const [photos, setPhotos] = useState<string[]>(initial?.photo_urls ?? []);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function handlePhotoUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    const { accepted, skipped } = photosToUpload(
      Array.from(files),
      photos.length,
    );
    setUploading(true);
    setUploadError(
      skipped
        ? `Each photo can be at most 5 MB, and an animal can have up to ${MAX_PHOTOS} photos.`
        : null,
    );

    for (const file of accepted) {
      try {
        const res = await fetch("/api/uploads/presigned-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content_type: file.type || "image/jpeg",
            size: file.size,
          }),
        });
        if (!res.ok) throw new Error("Failed to get upload URL");

        const { upload_url, public_url } = (await res.json()) as {
          upload_url: string;
          public_url: string;
        };

        const putRes = await fetch(upload_url, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type || "image/jpeg" },
        });
        if (!putRes.ok) throw new Error("Upload to storage failed");

        // Added as soon as it is stored, so a later failure does not lose it.
        setPhotos((prev) => [...prev, public_url]);
      } catch {
        setUploadError("Some photos could not be uploaded. Please try again.");
      }
    }

    setUploading(false);
    event.target.value = "";
  }

  function removePhoto(urlToRemove: string) {
    setPhotos((prev) => prev.filter((url) => url !== urlToRemove));
  }

  // React resets a form after running its `action`, which would lose what was
  // typed when a save is rejected; `action` is only the pre-hydration fallback.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Saving now would leave out the photos still uploading.
    if (uploading) return;
    const form = new FormData(event.currentTarget);
    startTransition(() => formAction(form));
  }

  function recordAnswer(name: string, value: string) {
    setAnswers((current) => ({ ...current, [name]: value }));
  }

  function clearAnswer(name: string) {
    // Not a form change event, so the count is updated here.
    setAnswers((current) => ({ ...current, [name]: "" }));
    setAnswered((count) => Math.max(0, count - 1));
  }

  function countAnswers(form: HTMLFormElement) {
    const data = new FormData(form);
    setAnswered(
      OPTIONAL_ANIMAL_FIELDS.filter((name) => {
        const value = data.get(name);
        return typeof value === "string" && value.trim() !== "";
      }).length,
    );
  }

  function choice<T extends string>(
    name: string,
    legend: string,
    options: readonly Option<T>[],
  ) {
    return (
      <OptionCardGroup
        name={name}
        legend={legend}
        options={options}
        value={(answers[name] || null) as T | null}
        onChange={(value) => recordAnswer(name, value)}
        onClear={() => clearAnswer(name)}
        optional
      />
    );
  }

  return (
    <form
      action={formAction}
      onSubmit={submit}
      onChange={(event) => countAnswers(event.currentTarget)}
      className="grid gap-x-10 lg:grid-cols-[minmax(0,1fr)_20rem]"
    >
      <aside className="h-fit rounded-2xl bg-mist p-card lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1">
        <h2 className="font-sign text-3xl font-extrabold leading-none">
          Help us find the right home
        </h2>
        <p className="mt-3">
          Add the details you know. Every compatibility and care question is
          optional, and can be left blank when it is not known.
        </p>
        <div className="mt-6">
          <p className="font-bold">
            {answered} of {OPTIONAL_ANIMAL_FIELDS.length} optional details added
          </p>
          <div
            className="mt-2 h-3 overflow-hidden rounded-full bg-white"
            role="progressbar"
            aria-label="Optional animal details completed"
            aria-valuemin={0}
            aria-valuemax={OPTIONAL_ANIMAL_FIELDS.length}
            aria-valuenow={answered}
          >
            <div
              className="h-full rounded-full bg-petrol transition-[width]"
              style={{
                width: `${(answered / OPTIONAL_ANIMAL_FIELDS.length) * 100}%`,
              }}
            />
          </div>
        </div>
      </aside>

      <div className="divide-y divide-line pt-8 lg:col-start-1 lg:row-start-1 lg:pt-0">
        <FormSection
          title="Photos"
          why="Add clear photos so adopters can see what the animal looks like."
        >
          <div className="space-y-3">
            {photos.map((url, index) => (
              <input
                key={`${url}-${index}`}
                type="hidden"
                name="photo_urls"
                value={url}
              />
            ))}

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {photos.map((url) => (
                <div key={url} className="group relative aspect-square">
                  <Image
                    src={url}
                    alt="Uploaded animal"
                    width={200}
                    height={200}
                    unoptimized
                    className="size-full rounded-xl object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removePhoto(url)}
                    aria-label="Remove photo"
                    className="absolute right-2 top-2 grid size-9 place-items-center rounded-lg bg-ink text-white transition-colors hover:bg-danger"
                  >
                    <X aria-hidden="true" className="size-5" />
                  </button>
                </div>
              ))}

              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-field bg-surface text-center font-bold text-petrol transition-colors hover:border-petrol hover:bg-mist has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-petrol">
                <ImagePlus aria-hidden="true" className="size-7" />
                <span>{uploading ? "Uploading…" : "Add photos"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="sr-only"
                  onChange={handlePhotoUpload}
                  disabled={uploading}
                />
              </label>
            </div>

            {uploadError && (
              <p role="alert" className="font-bold text-danger">
                {uploadError}
              </p>
            )}
          </div>
        </FormSection>

        <FormSection
          title="About the animal"
          why="Start with the details needed to publish a listing."
        >
          <div className="grid gap-6 sm:grid-cols-2">
            <TextField
              label="Name *"
              name="name"
              placeholder="e.g. Rex"
              defaultValue={values.name}
            />
            <label className="flex flex-col gap-1.5 text-lg font-bold leading-tight">
              Species *
              <select
                name="species"
                defaultValue={values.species || "dog"}
                className="field"
              >
                {SPECIES_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <TextField
              label="Age in months"
              name="age_in_months"
              type="number"
              min={0}
              defaultValue={values.age_in_months}
            />
            <label className="flex flex-col gap-1.5 text-lg font-bold leading-tight">
              District
              <select
                name="district"
                defaultValue={values.district}
                className="field"
              >
                <option value="">Not specified</option>
                {DISTRICT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            {choice("sex", "Sex", ANIMAL_SEX_OPTIONS)}
            {choice("is_neutered", "Is the animal neutered?", NEUTERED_OPTIONS)}
          </div>
        </FormSection>

        <FormSection
          title="Needs and appearance"
          why="These details help people understand the animal's everyday needs."
        >
          <div className="space-y-8">
            {choice("size", "Size", SIZE_OPTIONS)}
            {choice("activity_level", "Activity level", ACTIVITY_OPTIONS)}
            {choice("space_requirement", "Space requirement", SPACE_OPTIONS)}
            {choice("shedding", "Shedding", SHEDDING_OPTIONS)}
            {choice("grooming_needs", "Grooming needs", GROOMING_OPTIONS)}
          </div>
        </FormSection>

        <FormSection
          title="Living with others"
          why="Share what is known about the animal's interactions. Unknown is always a valid answer."
        >
          <div className="space-y-8">
            {choice(
              "behaves_well_with_children",
              "Behaves well with children",
              COMPATIBILITY_OPTIONS,
            )}
            {choice(
              "behaves_well_with_dogs",
              "Behaves well with dogs",
              COMPATIBILITY_OPTIONS,
            )}
            {choice(
              "behaves_well_with_cats",
              "Behaves well with cats",
              COMPATIBILITY_OPTIONS,
            )}
            {choice(
              "behaves_well_with_other_animals",
              "Behaves well with other animals",
              COMPATIBILITY_OPTIONS,
            )}
          </div>
        </FormSection>

        <FormSection
          title="Care and temperament"
          why="Add any other information that may help a future adopter prepare."
        >
          <div className="space-y-8">
            {choice("training_needs", "Training needs", TRAINING_OPTIONS)}
            {choice(
              "tolerance_for_time_alone",
              "Tolerance for time alone",
              TIME_ALONE_OPTIONS,
            )}
            {choice("noise_level", "Noise level", NOISE_OPTIONS)}
            {choice(
              "suitable_for_first_time_owners",
              "Suitable for first-time owners",
              FIRST_TIME_OWNER_OPTIONS,
            )}
            <TextField
              label="Special-care notes"
              name="special_care_notes"
              multiline
              maxLength={2000}
              defaultValue={values.special_care_notes}
            />
            <TextField
              label="Other details"
              name="other_details"
              multiline
              maxLength={2000}
              defaultValue={values.other_details}
            />
          </div>
        </FormSection>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-line bg-porcelain px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3.5 sm:mx-0 sm:px-0 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {state.error ? (
            <p role="alert" className="font-bold text-danger">
              {state.error}
            </p>
          ) : (
            <p className="text-muted">
              Fields marked * are required.
            </p>
          )}
          <button
            type="submit"
            disabled={pending || uploading}
            className={buttonClass()}
          >
            {pending ? pendingLabel : submitLabel}
          </button>
        </div>
      </div>
    </form>
  );
}
