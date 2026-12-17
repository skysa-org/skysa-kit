export {
	api,
	type ApiClient,
	ApiError,
	type Connection,
	type Grant,
	type InstanceConfig,
	type Refusal,
	type Result,
} from './api/client.js';
export { answer, type Asked, useInstanceConfig } from './api/instanceConfig.js';
export {
	ASK_AGAIN_MS,
	type AskAgainOptions,
	askAboutConnectCode,
	askHeldCodeAgain,
	codeWasRefused,
	type ConnectCodeOutcome,
	useConnectCodeHeldUntil,
} from './connect/gate.js';
export { useLatest } from './effects.js';
export {
	connectCodeAskedAt,
	connectCodeHeldUntil,
	dropConnectCode,
	heldConnectCode,
	heldConnectCodeShown,
	holdAcceptedCode,
	holdConnectCode,
	watchConnectCode,
} from './store/connectCode.js';
export {
	beginConnect,
	credentialFor,
	type CredentialRecord,
	forgetCredential,
	hashCredential,
	keepCredential,
	PENDING_CREDENTIAL_ID,
	pendingCredential,
	toBase64Url,
} from './store/credentials.js';
export { createEmitter, createStore } from './store/emitter.js';
export { makeWay, makeWayWhenAsked, updateChannel } from './sync/beforeUpdate.js';
export { isLongRun, PROGRESS_FROM, runBar, runCount, type RunCount } from './sync/progress.js';
export { createProviderFactory } from './sync/providers.js';
export { createRelayFactory, type RelayFactory } from './sync/relay.js';
export {
	browserEnvironment,
	type ClientStore,
	type Companion,
	createSyncScheduler,
	needsReconnect,
	type SchedulerEnvironment,
	type SchedulerStatus,
	type StuckOp,
	SYNC_WAIT_MS,
	type SyncPhase,
	type SyncScheduler,
	type SyncSchedulerOptions,
} from './sync/scheduler.js';
export type { TokenStates } from './sync/tokens.js';
export { keepAwakeWhileSyncing } from './sync/wakeLock.js';
export { afterThis, setTimer, sleep } from './timers.js';
