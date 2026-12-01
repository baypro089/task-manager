export const CACHE_TTL_USER = {
  USER_DETAIL: 300,      // 5 phút — user ít đổi
  USER_LIST: 60,         // 1 phút — list đổi khi có user mới
  USER_SEARCH: 30,       // 30 giây — search thay đổi nhanh
} as const;

export const CACHE_KEYS_USER = {
  userDetail: (id: string) => `user:detail:${id}`,
  userListVersion: 'user:list:version',
  userList: (version: number, queryHash: string) => `user:list:v${version}:${queryHash}`,
} as const;

export const CACHE_TTL_WORKSPACE = {
  WORKSPACE_DETAIL: 300,
  WORKSPACE_LIST: 60,
  MEMBER_LIST: 60,
} as const;

export const CACHE_KEYS_WORKSPACE = {
  detail: (id: string) => `workspace:detail:${id}`,
  listVersion: (userId: string) => `workspace:list:version:${userId}`,
  list: (userId: string, version: number) => `workspace:list:${userId}:v${version}`,
  memberList: (workspaceId: string) => `workspace:members:${workspaceId}`,
} as const;

export const CACHE_TTL_PROJECT = {
  PROJECT_DETAIL: 300,
  PROJECT_LIST: 60,
  STATUSES: 300,
} as const;

export const CACHE_KEYS_PROJECT = {
  detail: (id: string) => `project:detail:${id}`,
  listVersion: (workspaceId: string) => `project:list:version:${workspaceId}`,
  list: (workspaceId: string, version: number, hash: string) =>
    `project:list:${workspaceId}:v${version}:${hash}`,
  statuses: (projectId: string) => `project:statuses:${projectId}`,
} as const;

export const CACHE_TTL_TASK = { BOARD: 30, DETAIL: 120, LIST: 30 } as const;
export const CACHE_KEYS_TASK = {
  board: (projectId: string) => `task:board:${projectId}`,
  detail: (id: string) => `task:detail:${id}`,
  listVersion: (projectId: string) => `task:list:version:${projectId}`,
  list: (projectId: string, v: number, hash: string) => `task:list:${projectId}:v${v}:${hash}`,
} as const;

export const CACHE_TTL_LABEL = { LABEL_LIST: 120 } as const;
export const CACHE_KEYS_LABEL = {
  list: (projectId: string) => `label:list:${projectId}`,
  version: (projectId: string) => `label:list:version:${projectId}`,
} as const;