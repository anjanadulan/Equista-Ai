import Link from "next/link"
import { dateText } from "@/lib/workspace/dates"
import {
  ArrowLeftIcon,
  IdentificationCardIcon,
  LockSimpleIcon,
} from "@phosphor-icons/react/dist/ssr"
import { CLAIM_STATUSES } from "@/lib/claims/model"
import type { ClaimDetail, ClaimSummary } from "@/lib/claims/model"
import type { ClaimStatus } from "@/lib/workspace/model"
import { ClaimDecisionForm, WithdrawClaimForm } from "./claim-forms"
import {
  Action,
  ActionLink,
  Feedback,
  ItemDetails,
  PageHeading,
  Panel,
  Status,
} from "./ui"
import { WorkflowFilters, WorkflowPagination } from "./workflow-list"

export function claimStatusFilter(raw: string | string[] | undefined) {
  return CLAIM_STATUSES.find((status) => status === raw) ?? null
}

export function ClaimRow({
  claim,
  staff = false,
}: {
  claim: ClaimSummary
  staff?: boolean
}) {
  return (
    <Link
      className="eq-row eq-row-link"
      prefetch={false}
      href={(staff ? "/workspace/review/" : "/workspace/claims/") + claim.id}
    >
      <span className="eq-row-icon tone-blue">
        <IdentificationCardIcon size={21} aria-hidden />
      </span>
      <span className="eq-row-text">
        <strong>{claim.title}</strong>
        <small>
          {staff && claim.claimantName + " · "}
          {dateText(claim.at, false, "Asia/Colombo")}
        </small>
      </span>
      <span className="eq-tags">
        <Status>{claim.status}</Status>
        {staff &&
          claim.reviewConflict &&
          (claim.status === "Pending" || claim.status === "Approved") && (
            <Status>Needs another custodian</Status>
          )}
      </span>
    </Link>
  )
}

export function ClaimsScreen({
  claims,
  status,
  page,
  hasMore,
  staff = false,
}: {
  claims: ClaimSummary[]
  status: ClaimStatus | null
  page: number
  hasMore: boolean
  staff?: boolean
}) {
  const path = staff ? "/workspace/review" : "/workspace/claims"
  return (
    <>
      <PageHeading
        title={staff ? "Review queue" : "My claims"}
        detail={
          staff
            ? "Review ownership evidence and record verified handovers."
            : "Follow ownership decisions and handover updates."
        }
      />
      <WorkflowFilters
        path={path}
        active={status}
        items={[
          { value: null, label: "All claims" },
          ...CLAIM_STATUSES.map((value) => ({ value, label: value })),
        ]}
      />
      {claims.length ? (
        <div className="eq-list">
          {claims.map((claim) => (
            <ClaimRow key={claim.id} claim={claim} staff={staff} />
          ))}
        </div>
      ) : (
        <Feedback
          title="No claims in this view"
          detail={
            staff
              ? "New claims will appear in the queue."
              : "Start a claim from a found item or possible match."
          }
          href={staff ? undefined : "/workspace/search?kind=Found"}
          linkLabel="Find items"
        />
      )}
      <WorkflowPagination
        path={path}
        filter={status}
        page={page}
        hasMore={hasMore}
      />
    </>
  )
}

export function ClaimScreen({
  claim,
  staff = false,
  submitted = false,
}: {
  claim: ClaimDetail
  staff?: boolean
  submitted?: boolean
}) {
  const approved = claim.status === "Approved"
  const pending = claim.status === "Pending"
  return (
    <>
      <Link
        className="eq-back"
        href={staff ? "/workspace/review" : "/workspace/claims"}
      >
        <ArrowLeftIcon size={16} aria-hidden />{" "}
        {staff ? "Review queue" : "My claims"}
      </Link>
      <PageHeading
        title={staff ? "Review ownership claim" : "Claim details"}
        action={<Status>{claim.status}</Status>}
      />
      {submitted && (
        <p role="status" className="eq-form-success">
          Claim submitted for private review.
        </p>
      )}
      <ItemDetails listing={claim.found} />
      <div className="eq-detail-columns">
        <Panel className="eq-detail-panel">
          <h2>
            <LockSimpleIcon size={22} aria-hidden /> Private ownership evidence
          </h2>
          {claim.evidence === null ? (
            <p className="eq-helper">Evidence is currently unavailable.</p>
          ) : (
            <p className="eq-private-text">{claim.evidence}</p>
          )}
          <dl className="eq-facts">
            {staff && (
              <div>
                <dt>Claimant</dt>
                <dd>{claim.claimantName}</dd>
              </div>
            )}
            <div>
              <dt>Submitted</dt>
              <dd>{dateText(claim.at, true, "Asia/Colombo")}</dd>
            </div>
            {claim.lost && (
              <div>
                <dt>Linked lost report</dt>
                <dd>
                  {staff &&
                  claim.lost.status === "Open" &&
                  !claim.lost.hidden ? (
                    <Link
                      className="eq-text-link"
                      href={"/workspace/search/" + claim.lost.id}
                    >
                      {claim.lost.title}
                    </Link>
                  ) : (
                    claim.lost.title
                  )}
                  {staff &&
                    " · " +
                      claim.lost.status +
                      (claim.lost.hidden ? " · Hidden" : "")}
                </dd>
              </div>
            )}
            {staff && (
              <div>
                <dt>Found report</dt>
                <dd>
                  {claim.foundStatus}
                  {claim.foundHidden && " · Hidden"}
                </dd>
              </div>
            )}
          </dl>
          {staff && claim.foundDetails && (
            <div className="eq-private">
              <h3>Finder’s private report details</h3>
              <p className="eq-private-text">{claim.foundDetails}</p>
            </div>
          )}
        </Panel>
        <Panel className="eq-detail-panel">
          <h2>
            <IdentificationCardIcon size={23} weight="duotone" aria-hidden />{" "}
            Review and handover
          </h2>
          {staff && claim.claimantOwnsTag && (
            <p className="eq-helper">Claimant owns the scanned tag for this item</p>
          )}
          {claim.reason && (
            <div className="eq-private">
              <h3>Decision reason</h3>
              <p className="eq-private-text">{claim.reason}</p>
            </div>
          )}
          {staff && claim.reviewConflict && (pending || approved) && (
            <>
              <p className="eq-helper">Needs another custodian</p>
              <div className="eq-form-actions">
                <Action disabled>
                  {pending ? "Approve claim" : "Record handover"}
                </Action>
                <Action variant="danger" disabled>
                  {pending ? "Reject claim" : "Revoke and reject"}
                </Action>
              </div>
            </>
          )}
          {pending && (
            <p className="eq-helper">
              A custodian verifies the claim before releasing the item.
            </p>
          )}
          {approved && (
            <p className="eq-helper">
              Ownership approved. A custodian can record the return.
            </p>
          )}
          {claim.linkedLostVerified &&
            (approved || claim.status === "Handed over") && (
              <p className="eq-helper">
                The custodian verified the linked lost report.
              </p>
            )}
          {claim.handovers.length > 0 && (
            <ul className="eq-handover-list">
              {claim.handovers.map((attempt) => (
                <li key={attempt.id}>
                  <Status>{attempt.outcome}</Status>{" "}
                  <time dateTime={attempt.at}>
                    {dateText(attempt.at, true, "Asia/Colombo")}
                  </time>
                  {attempt.note && <p>{attempt.note}</p>}
                </li>
              ))}
            </ul>
          )}
          {staff &&
            !claim.reviewConflict &&
            approved &&
            (claim.foundStatus === "Open" && !claim.foundHidden ? (
              <ActionLink href={"/workspace/review/" + claim.id + "/handover"}>
                Record handover
              </ActionLink>
            ) : (
              <p className="eq-helper">
                Handover requires an open, visible found report.
              </p>
            ))}
          {!staff && pending && <WithdrawClaimForm id={claim.id} />}
        </Panel>
      </div>
      {staff && !claim.reviewConflict && (pending || approved) && (
        <ClaimDecisionForm
          key={claim.status}
          id={claim.id}
          approved={approved}
          canApprove={claim.canApprove}
          foundRevision={claim.foundRevision}
          lostRevision={claim.lost?.revision ?? null}
        />
      )}
    </>
  )
}
