import { createProfileImageStore } from '../creatorProfiles/profileImageStore';

/** パブリッシャーのプロフィール（§21）の受け皿画像の置き場（data 相対） */
export const INBOX_PUBLISHER_PROFILE_DIR = '.inbox/publisher-profiles';

const store = createProfileImageStore(INBOX_PUBLISHER_PROFILE_DIR);

export const savePublisherProfileImage = store.save;
export const removeStalePublisherProfileImages = store.removeStale;
export const removePublisherProfileImageDir = store.removeDir;
export const readPublisherProfileImage = store.read;
