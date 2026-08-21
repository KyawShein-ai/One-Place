/**
 * Production Socket.IO scaling policy.
 *
 * Multi-instance Socket.IO requires a shared adapter (e.g. Redis) and sticky
 * sessions. This codebase does not ship a Redis adapter yet — production must
 * run a single API instance until that work is completed.
 */
export type SocketIoScaleConfig = {
  NODE_ENV: 'development' | 'test' | 'production';
  SOCKET_IO_DEPLOYMENT_MODE: 'single' | 'multi';
};

export function assertSocketIoDeploymentSafety(config: SocketIoScaleConfig): void {
  if (config.NODE_ENV !== 'production') {
    return;
  }

  if (config.SOCKET_IO_DEPLOYMENT_MODE === 'multi') {
    throw new Error(
      'SOCKET_IO_DEPLOYMENT_MODE=multi is not supported yet. ' +
        'Run a single Railway/API replica (SOCKET_IO_DEPLOYMENT_MODE=single) until a shared ' +
        'Socket.IO adapter (e.g. Redis) and sticky sessions are implemented.',
    );
  }
}
