import { displayValue } from "@/lib/i18n/labels"
import { getTranslator } from "@/lib/i18n/server"
import { MotionList } from "@/components/ui/motion-list"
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

export async function ClaimRow({
  claim,
  staff = false,
}: {
  claim: ClaimSummary
  staff?: boolean
}) {
  const { t, locale } = await getTranslator()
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
          {dateText(claim.at, false, "Asia/Colombo", locale)}
        </small>
      </span>
      <span className="eq-tags">
        <Status>{claim.status}</Status>
        {staff &&
          claim.reviewConflict &&
          (claim.status === "Pending" || claim.status === "Approved") && (
            <Status>{t("claims.needsAnotherCustodian")}</Status>
          )}
      </span>
    </Link>
  )
}

export async function ClaimsScreen({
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
  const translator = await getTranslator()
  const { t } = translator
  const path = staff ? "/workspace/review" : "/workspace/claims"
  return (
    <>
      <PageHeading
        title={staff ? t("claims.reviewQueue") : t("claims.myClaims")}
        detail={
          staff
            ? t("claims.reviewOwnershipEvidenceAndRecordVerifiedHandovers")
            : t("claims.followOwnershipDecisionsAndHandoverUpdates")
        }
      />
      <WorkflowFilters
        path={path}
        active={status}
        items={[
          { value: null, label: t("claims.allClaims") },
          ...CLAIM_STATUSES.map((value) => ({ value, label: displayValue(translator, value) })),
        ]}
      />
      <MotionList
        empty={
          <Feedback
            title={t("claims.noClaimsInThisView")}
            detail={
              staff
                ? t("claims.newClaimsWillAppearInTheQueue")
                : t("claims.startAClaimFromAFoundItem")
            }
            href={staff ? undefined : "/workspace/search?kind=Found"}
            linkLabel={t("claims.findItems")}
          />
        }
      >
        {claims.map((claim) => (
          <ClaimRow key={claim.id} claim={claim} staff={staff} />
        ))}
      </MotionList>
      <WorkflowPagination
        path={path}
        filter={status}
        page={page}
        hasMore={hasMore}
      />
    </>
  )
}

export async function ClaimScreen({
  claim,
  staff = false,
  submitted = false,
}: {
  claim: ClaimDetail
  staff?: boolean
  submitted?: boolean
}) {
  const translator = await getTranslator()
  const { t, locale } = translator
  const approved = claim.status === "Approved"
  const pending = claim.status === "Pending"
  return (
    <>
      <Link
        className="eq-back"
        href={staff ? "/workspace/review" : "/workspace/claims"}
      >
        <ArrowLeftIcon size={16} aria-hidden />{" "}
        {staff ? t("claims.reviewQueue") : t("claims.myClaims")}
      </Link>
      <PageHeading
        title={staff ? t("claims.reviewOwnershipClaim") : t("claims.claimDetails")}
        action={<Status>{claim.status}</Status>}
      />
      {submitted && (
        <p role="status" className="eq-form-success">
          {t("claims.claimSubmittedForPrivateReview")}
        </p>
      )}
      <ItemDetails listing={claim.found} />
      <div className="eq-detail-columns">
        <Panel className="eq-detail-panel">
          <h2>
            <LockSimpleIcon size={22} aria-hidden /> {" "}{t("claims.privateOwnershipEvidence")}
          </h2>
          {claim.evidence === null ? (
            <p className="eq-helper">{t("claims.evidenceIsCurrentlyUnavailable")}</p>
          ) : (
            <p className="eq-private-text">{claim.evidence}</p>
          )}
          <dl className="eq-facts">
            {staff && (
              <div>
                <dt>{t("claims.claimant")}</dt>
                <dd>{claim.claimantName}</dd>
              </div>
            )}
            <div>
              <dt>{t("claims.submitted")}</dt>
              <dd>{dateText(claim.at, true, "Asia/Colombo", locale)}</dd>
            </div>
            {claim.lost && (
              <div>
                <dt>{t("claims.linkedLostReport")}</dt>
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
                      displayValue(translator, claim.lost.status) +
                      (claim.lost.hidden ? t("claims.hidden") : "")}
                </dd>
              </div>
            )}
            {staff && (
              <div>
                <dt>{t("claims.foundReport")}</dt>
                <dd>
                  {displayValue(translator, claim.foundStatus)}
                  {claim.foundHidden && t("claims.hidden")}
                </dd>
              </div>
            )}
          </dl>
          {staff && claim.foundDetails && (
            <div className="eq-private">
              <h3>{t("claims.finderSPrivateReportDetails")}</h3>
              <p className="eq-private-text">{claim.foundDetails}</p>
            </div>
          )}
        </Panel>
        <Panel className="eq-detail-panel">
          <h2>
            <IdentificationCardIcon size={23} weight="duotone" aria-hidden />{" "}
            {t("claims.reviewAndHandover")}
          </h2>
          {staff && claim.claimantOwnsTag && (
            <p className="eq-helper">{t("claims.claimantOwnsTheScannedTagForThis")}</p>
          )}
          {claim.reason && (
            <div className="eq-private">
              <h3>{t("claims.decisionReason")}</h3>
              <p className="eq-private-text">{claim.reason}</p>
            </div>
          )}
          {staff && claim.reviewConflict && (pending || approved) && (
            <>
              <p className="eq-helper">{t("claims.needsAnotherCustodian")}</p>
              <div className="eq-form-actions">
                <Action disabled>
                  {pending ? t("claims.approveClaim") : t("claims.recordHandover")}
                </Action>
                <Action variant="danger" disabled>
                  {pending ? t("claims.rejectClaim") : t("claims.revokeAndReject")}
                </Action>
              </div>
            </>
          )}
          {pending && (
            <p className="eq-helper">
              {t("claims.aCustodianVerifiesTheClaimBeforeReleasing")}
            </p>
          )}
          {approved && (
            <p className="eq-helper">
              {t("claims.ownershipApprovedACustodianCanRecordThe")}
            </p>
          )}
          {claim.linkedLostVerified &&
            (approved || claim.status === "Handed over") && (
              <p className="eq-helper">
                {t("claims.theCustodianVerifiedTheLinkedLostReport")}
              </p>
            )}
          {claim.handovers.length > 0 && (
            <ul className="eq-handover-list">
              {claim.handovers.map((attempt) => (
                <li key={attempt.id}>
                  <Status>{attempt.outcome}</Status>{" "}
                  <time dateTime={attempt.at}>
                    {dateText(attempt.at, true, "Asia/Colombo", locale)}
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
                {t("claims.recordHandover")}
              </ActionLink>
            ) : (
              <p className="eq-helper">
                {t("claims.handoverRequiresAnOpenVisibleFoundReport")}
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
