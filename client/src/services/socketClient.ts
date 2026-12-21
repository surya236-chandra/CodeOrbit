import type { ExecutionJobDto } from '@codeorbit/shared';
import { type Socket, io } from 'socket.io-client';

export interface ExecutionStreamEvent {
  type: 'queued' | 'running' | 'completed' | 'cancelled';
  job: ExecutionJobDto;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

let sharedSocket: Socket | null = null;

function getExecutionSocket(): Socket {
  if (!sharedSocket) {
    const endpoint = API_BASE ? `${API_BASE.replace(/\/+$/, '')}/executions` : '/executions';
    sharedSocket = io(endpoint, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay: 1000
    });
  }
  return sharedSocket;
}

/**
 * Joins an execution job room over authenticated Socket.IO and invokes `onEvent`
 * whenever status/output updates arrive. Returns a cleanup callback.
 */
export function subscribeToExecutionJob(
  jobId: string,
  onEvent: (event: ExecutionStreamEvent) => void
): () => void {
  const socket = getExecutionSocket();

  const handleUpdate = (event: ExecutionStreamEvent) => {
    if (event.job?.id === jobId) {
      onEvent(event);
    }
  };

  const joinRoom = () => {
    socket.emit('join:job', jobId);
  };

  socket.on('job:update', handleUpdate);
  socket.on('connect', joinRoom);
  if (socket.connected) {
    joinRoom();
  } else {
    socket.connect();
  }

  return () => {
    socket.off('job:update', handleUpdate);
    socket.off('connect', joinRoom);
    if (socket.connected) {
      socket.emit('leave:job', jobId);
    }
  };
}
