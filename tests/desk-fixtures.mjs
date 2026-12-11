// Public fixture key used only in isolated databases.
export const deskTestKeySql = "decode(repeat('2a',32),'hex')"

export function deskTestPinSql(claimExpression) {
  return `(SELECT equista.desk_handover_pin(salt,${deskTestKeySql})
    FROM equista.handover_codes WHERE claim_id=${claimExpression})`
}
