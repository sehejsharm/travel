"use client";

import Link from "next/link";
import type { Trip, TripItem } from "@/lib/domain/types";
import { daysBetween } from "@/lib/rules";
import { lastBackupAt } from "@/lib/store/backup";
import { dismissPrompt } from "@/lib/store/state";
import { BorderlessButton } from "./form";
import { SECONDARY_BUTTON_CLASSES } from "./styles";
import { Card } from "./ui";

interface Prompt {
  id: string;
  title: string;
  body: string;
  href: string;
  cta: string;
}

/**
 * What creation deliberately did not ask for, asked later and only once the
 * trip is real enough to make the question worth answering. Each can be waved
 * away for good.
 */
function pending(trip: Trip, items: TripItem[], lastBackup: string | undefined, now: Date): Prompt[] {
  const dismissed = new Set(trip.dismissedPrompts ?? []);
  const prompts: Prompt[] = [];

  if (trip.datesTbd) {
    prompts.push({
      id: "dates",
      title: "Add your dates",
      body: "Visa and passport checks, weather and jet lag are waiting on them.",
      href: "/trip",
      cta: "Add dates",
    });
  }

  if (trip.travelers.length === 0) {
    prompts.push({
      id: "travelers",
      title: "Who is going?",
      body: "Visas, passport validity and insurance all check per traveller.",
      href: "/trip",
      cta: "Add travellers",
    });
  }

  if (!trip.interests?.length && items.length >= 2) {
    prompts.push({
      id: "interests",
      title: "Pick what you are into",
      body: "Discover suggests things to do under headings you choose.",
      href: "/discover",
      cta: "Pick interests",
    });
  }

  if (!trip.budgetTarget && items.some((item) => item.cost)) {
    prompts.push({
      id: "budget",
      title: "Set a budget target?",
      body: "You have prices filed. A target turns them into a number that means something.",
      href: "/trip",
      cta: "Set a target",
    });
  }

  // The trips are on this device alone, and a phone lost on the way takes
  // them, so a trip close at hand with no recent backup asks for one.
  const startsIn = daysBetween(now, trip.startDate);
  if (!trip.datesTbd && startsIn > -1 && startsIn <= 14 && (!lastBackup || daysBetween(lastBackup, now) > 14)) {
    prompts.push({
      id: "backup",
      title: "Back up before you go",
      body: "Your trips are only on this device. Save a backup file and keep a copy somewhere else, such as a private cloud drive.",
      href: "/more#this-device",
      cta: "Back up",
    });
  }

  return prompts.filter((prompt) => !dismissed.has(prompt.id));
}

export function DeferredPrompts({ trip, items }: { trip: Trip; items: TripItem[] }) {
  // One at a time: a stack of nags is just a second empty state.
  const prompt = pending(trip, items, lastBackupAt(), new Date())[0];
  if (!prompt) return null;

  return (
    <Card className="animate-rise flex items-start gap-3 border-accent/40 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-headline">{prompt.title}</p>
        <p className="mt-1 text-subheadline text-ink-soft">{prompt.body}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link href={prompt.href} className={SECONDARY_BUTTON_CLASSES}>
            {prompt.cta}
          </Link>
          <BorderlessButton type="button" onClick={() => dismissPrompt(trip.id, prompt.id)}>
            Not now
          </BorderlessButton>
        </div>
      </div>
    </Card>
  );
}
