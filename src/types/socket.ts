import type { DefaultEventsMap, Server, Socket } from 'socket.io';

export interface SocketUserData {
    user: {
        id: string;
        jti: string;
    };
}

export type NotificationSocket = Socket<
    DefaultEventsMap,
    DefaultEventsMap,
    DefaultEventsMap,
    SocketUserData
>;

export type NotificationSocketServer = Server<
    DefaultEventsMap,
    DefaultEventsMap,
    DefaultEventsMap,
    SocketUserData
>;
