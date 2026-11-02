// src/lib/approvalEvents.ts
import React from 'react';
import { useLocation } from 'react-router-dom';
import { apiRequest } from './api';

const APPROVALS_CHANGED_EVENT = 'opspilot:approvals-changed';
const POLL_INTERVAL_MS = 30_000;

interface ApprovalsChangedDetail {
  /** Optional optimistic change, e.g. -1 right after approving one item. */
  delta?: number;
}

/**
 * Call this after ANY action that changes pending approvals
 * (approve, reject, create a workflow that needs approval, etc.).
 * The sidebar badge updates instantly and then re-syncs with the server.
 */
export function notifyApprovalsChanged(detail: ApprovalsChangedDetail = {}): void {
  window.dispatchEvent(new CustomEvent<ApprovalsChangedDetail>(APPROVALS_CHANGED_EVENT, { detail }));
}

/**
 * Live pending-approvals count. Stays in sync via:
 *  1. notifyApprovalsChanged() events (instant)
 *  2. route changes
 *  3. window focus / tab becoming visible again
 *  4. light polling every 30s while the tab is visible
 */
export function useApprovalCount(): number {
  const [count, setCount] = React.useState(0);
  const requestId = React.useRef(0);
  const location = useLocation();

  const refresh = React.useCallback(async () => {
    const myId = ++requestId.current;
    try {
      const items = await apiRequest<{ id: string }[]>('/workflows/approvals');
      // Ignore stale responses that finished after a newer request started.
      if (myId === requestId.current) setCount(items.length);
    } catch {
      /* keep the last known count on failure */
    }
  }, []);

  // Initial load + whenever the user navigates
  React.useEffect(() => {
    void refresh();
  }, [refresh, location.pathname]);

  React.useEffect(() => {
    const onChanged = (e: Event) => {
      const delta = (e as CustomEvent<ApprovalsChangedDetail>).detail?.delta;
      if (typeof delta === 'number') {
        setCount((c) => Math.max(0, c + delta)); // optimistic update
      }
      void refresh(); // confirm with the server
    };
    const onFocus = () => void refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };

    window.addEventListener(APPROVALS_CHANGED_EVENT, onChanged);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, POLL_INTERVAL_MS);

    return () => {
      window.removeEventListener(APPROVALS_CHANGED_EVENT, onChanged);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [refresh]);

  return count;
}