"use client";

import { useState } from "react";

import { Avatar } from "@/components/ui/avatar";
import { AVATAR_KEYS, type AvatarKey } from "@/lib/profiles/avatars";
import { DISPLAY_NAME_MAX } from "@/lib/validation/profile";

/**
 * Name + avatar (9B.2). Plain form fields (radios), so it also works before JavaScript loads;
 * with JavaScript the big avatar previews your pick at once. Avatars have no visible names.
 */
export function ProfileForm({
  name,
  avatar,
  action,
}: {
  name: string;
  avatar: AvatarKey;
  action: (formData: FormData) => Promise<void>;
}) {
  const [picked, setPicked] = useState<AvatarKey>(avatar);

  return (
    <form action={action} className="card flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-6">
        <div className="rounded-full bg-[conic-gradient(from_200deg,#c6ff3d,#ff4fa3,#c6ff3d)] p-[5px]">
          <div className="rounded-full bg-[#17171c] p-1">
            <Avatar kind={picked} size={104} />
          </div>
        </div>
        <div className="flex min-w-0 flex-[1_1_18rem] flex-col gap-2">
          <label htmlFor="display-name" className="text-sm text-zinc-300">
            Your name, as your crew sees it
          </label>
          <div className="flex flex-wrap gap-2.5">
            <input
              id="display-name"
              name="displayName"
              defaultValue={name}
              required
              maxLength={DISPLAY_NAME_MAX}
              autoComplete="nickname"
              className="field min-w-0 flex-[1_1_14rem] text-base"
            />
            <button type="submit" className="btn btn-primary min-h-12 px-6">
              Save
            </button>
          </div>
          <p className="text-[13px] text-zinc-400">
            Signed in with Google. Your email is never shown to the group.
          </p>
        </div>
      </div>

      {/* Declutter pass: the 10 avatars stay folded until you want to change yours. The radios
          are still part of the form while closed, so Save keeps your current pick. */}
      <details className="group">
        <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-zinc-300 hover:text-white [&::-webkit-details-marker]:hidden">
          Change avatar
          <span aria-hidden="true" className="text-zinc-400 group-open:rotate-180">
            ▾
          </span>
        </summary>
        <fieldset className="mt-2 flex flex-col gap-2.5">
          <legend className="sr-only">Pick your avatar</legend>
          <div className="flex flex-wrap gap-1.5">
            {AVATAR_KEYS.map((key, i) => (
              <label
                key={key}
                className="cursor-pointer rounded-full p-1 has-checked:shadow-[0_0_0_3px_#c6ff3d,0_0_24px_rgb(198_255_61/0.45)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
              >
                <input
                  type="radio"
                  name="avatar"
                  value={key}
                  checked={picked === key}
                  onChange={() => setPicked(key)}
                  className="sr-only"
                />
                <Avatar kind={key} size={50} label={`Avatar ${i + 1}`} />
              </label>
            ))}
          </div>
        </fieldset>
      </details>
    </form>
  );
}
