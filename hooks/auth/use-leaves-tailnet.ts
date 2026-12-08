import { useAccounts } from "@/lib/accounts";

/**
 * Whether removing the open account takes its Tailscale node off the tailnet.
 * Another account on the same server can go on using it.
 */
export function useLeavesTailnet(): boolean {
  const { accounts, activeId } = useAccounts();
  const node = accounts.find((account) => account.id === activeId)?.node;
  return (
    !!node &&
    !accounts.some(
      (account) => account.id !== activeId && account.node === node,
    )
  );
}
