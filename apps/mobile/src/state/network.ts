import { useNetworkState } from "expo-network";

/**
 * Offline means "no usable network", not "this request failed". The banner must
 * not appear while the network is still being probed on cold start, so unknown
 * states count as online.
 */
export function useIsOffline(): boolean {
  const state = useNetworkState();
  if (state.isConnected === false) {
    return true;
  }
  return state.isInternetReachable === false;
}
