/**
 * Privacy-respecting conversion and funnel event tracking utility for FinanTool.
 * Logs structured analytics events locally and in development console without cookies or third-party pixels.
 */

export type FunnelEventType =
  | 'page_view'
  | 'use_calculator'
  | 'save_scenario'
  | 'open_auth'
  | 'start_checkout'
  | 'complete_purchase'
  | 'download_report'
  | 'analyze_document';

export interface FunnelEventPayload {
  event: FunnelEventType;
  route?: string;
  product?: string;
  value?: number;
  timestamp: string;
}

export function trackFunnelEvent(
  event: FunnelEventType,
  metadata: { route?: string; product?: string; value?: number } = {}
): void {
  const payload: FunnelEventPayload = {
    event,
    route: metadata.route,
    product: metadata.product,
    value: metadata.value,
    timestamp: new Date().toISOString(),
  };

  if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') {
    console.debug('[FinanTool CRO Funnel]', payload);
  }

  // Optional local session store accumulation for internal CRO debugging
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem('finantool_cro_events_v1');
      const events: FunnelEventPayload[] = raw ? JSON.parse(raw) : [];
      events.push(payload);
      // Keep last 50 events
      if (events.length > 50) events.shift();
      window.sessionStorage.setItem('finantool_cro_events_v1', JSON.stringify(events));
    } catch {
      // Ignore storage errors
    }
  }
}
