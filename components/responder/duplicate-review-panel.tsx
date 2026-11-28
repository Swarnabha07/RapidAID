"use client";

import { useState } from "react";
import { Link2, Link2Off } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionAlert } from "@/components/responder/queue-state";
import { confirmDuplicate, dismissDuplicate, unlinkDuplicate } from "@/lib/firebase/firestore";
import { useActionSubmit } from "@/lib/hooks/use-action-submit";
import type { ReportLinkFields } from "@/lib/types/incident";
import { DUPLICATE_REVIEW_REASON_TEXT, type DuplicateReviewReason } from "@/lib/constants/report";
import { linkedLabel } from "@/lib/utils/duplicate-groups";

export interface ReviewSubject extends ReportLinkFields {
  id: string;
  isSOS: boolean;
  status: string;
}

/**
 * Duplicate information and the human review actions for ONE report. Nothing is applied locally:
 * the server validates every action (role, dashboard, SOS exclusion, the suggested primaries it
 * stored, the 30 min / 0.5 km re-check) and the live snapshot updates the row. peopleAffected is
 * never changed by linking or unlinking.
 */
export function DuplicateReviewPanel({
  incident,
  loadedLinked,
  onSelect,
}: {
  incident: ReviewSubject;
  /** Ids of linked reports that are loaded in this queue. */
  loadedLinked: readonly string[];
  onSelect?: (id: string) => void;
}) {
  const submit = useActionSubmit();
  const [notice, setNotice] = useState<string | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const resolved = incident.status === "Resolved";

  const hasContent =
    incident.reviewPending || incident.isDuplicateOf !== null || incident.linkedCount > 0 || loadedLinked.length > 0;
  if (!hasContent) return null;

  const candidates = incident.reviewCandidateIds;
  const selected = choice ?? (candidates.length === 1 ? candidates[0] : null);

  const run = async (action: () => Promise<void>, message: string) => {
    setNotice(null);
    if (await submit.run(action)) {
      setNotice(message);
      setConfirmUnlink(false);
    }
  };

  const select = (id: string) => (
    <button type="button" onClick={() => onSelect?.(id)} className="font-medium text-brand-teal hover:underline">
      {id}
    </button>
  );

  return (
    <div className="mt-4 rounded-md border border-white/10 bg-ink p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-text-inverse-muted/70">
        <Link2 size={12} /> Duplicate reports
      </p>

      {incident.reviewPending && (
        <div className="mt-2">
          <p className="text-[13px] font-medium text-[#ffb36b]">Possible duplicate: review needed</p>
          <p className="mt-1 text-[12px] leading-relaxed text-text-inverse-muted">
            {incident.reviewReason
              ? DUPLICATE_REVIEW_REASON_TEXT[incident.reviewReason as DuplicateReviewReason] ?? "Not linked automatically."
              : "Not linked automatically."}{" "}
            The report stays visible until you decide. Affected-people counts are never added together.
          </p>
          {candidates.length > 0 && (
            <fieldset className="mt-2 space-y-1">
              <legend className="text-[11px] text-text-inverse-muted">Suggested primary report</legend>
              {candidates.map((id) => (
                <label key={id} className="flex items-center gap-2 text-[12.5px] text-white/85">
                  {candidates.length > 1 && (
                    <input type="radio" name={`primary-${incident.id}`} checked={selected === id} onChange={() => setChoice(id)} />
                  )}
                  {select(id)}
                </label>
              ))}
            </fieldset>
          )}
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              disabled={submit.submitting || resolved || incident.isSOS || !selected}
              onClick={() =>
                run(() => confirmDuplicate(incident.id, selected ?? undefined), "Confirmed as a duplicate. The queue updates from the live feed.")
              }
            >
              Confirm duplicate
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="bg-transparent text-white border-white/15 hover:bg-white/5"
              disabled={submit.submitting}
              onClick={() => run(() => dismissDuplicate(incident.id), "Suggestion dismissed. This stays a separate report.")}
            >
              Not a duplicate
            </Button>
          </div>
          {candidates.length > 1 && !selected && (
            <p className="mt-1.5 text-[11px] text-text-inverse-muted">Choose a suggested report to confirm.</p>
          )}
        </div>
      )}

      {incident.isDuplicateOf && (
        <div className="mt-2">
          <p className="text-[13px] text-white/85">
            Linked to {select(incident.isDuplicateOf)}{" "}
            <span className="text-text-inverse-muted">
              ({incident.duplicateLinkedBy === "human" ? "confirmed by a responder" : incident.duplicateLinkedBy === "auto" ? "linked automatically" : "link source not recorded"})
            </span>
          </p>
          {!confirmUnlink ? (
            <button
              type="button"
              onClick={() => setConfirmUnlink(true)}
              disabled={submit.submitting}
              className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] text-[#ffb36b] hover:underline"
            >
              <Link2Off size={13} /> This is not a duplicate: unlink
            </button>
          ) : (
            <div className="mt-2 flex items-center gap-2 text-[12px] text-text-inverse-muted">
              <span>Unlink and handle it as a separate report?</span>
              <Button
                size="sm"
                disabled={submit.submitting}
                onClick={() => run(() => unlinkDuplicate(incident.id), "Unlinked. This is a separate report again.")}
              >
                Unlink
              </Button>
              <button type="button" onClick={() => setConfirmUnlink(false)} className="hover:underline">
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {(incident.linkedCount > 0 || loadedLinked.length > 0) && (
        <div className="mt-2 text-[12.5px] text-text-inverse-muted">
          <p className="text-white/85">{linkedLabel(loadedLinked.length, Math.max(incident.linkedCount, loadedLinked.length))}</p>
          {loadedLinked.length > 0 && (
            <p className="mt-0.5 flex flex-wrap gap-x-2">
              {loadedLinked.map((id) => (
                <span key={id}>{select(id)}</span>
              ))}
            </p>
          )}
          <p className="mt-1 text-[11px]">Each report keeps its own affected-people count; counts are not added.</p>
        </div>
      )}

      {notice && (
        <p className="mt-3 rounded-md bg-normal-soft px-3 py-2 text-[12.5px] text-[#5fd996]" role="status">
          {notice}
        </p>
      )}
      <ActionAlert message={submit.error} />
    </div>
  );
}
