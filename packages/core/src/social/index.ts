export { verifyMetaSignature, metaVerifyChallenge, parseMetaWebhook, type SocialEvent, type SocialPlatform } from './webhook';
export { SocialError, listAvailablePages, connectPage, disconnectPage, listConnectedPages, type AvailablePage, type ConnectedPage, type PageOwner, type PagePlatform, type SocialDeps } from './pages';
export { ingestSocialEvents, listSocialMessages, listContactSocialMessages, linkSocialIdentity, SOCIAL_INTENTS, type SocialIntent, type SocialMessageRow } from './inbox';
export { runSocialUnderstanding, socialIntentAnswerSchema, SOCIAL_UNDERSTAND_FEATURE, type SocialClassifier, type SocialIntentAnswer, type SocialUnderstandReport } from './understand';
// ADR 0117: posting.
export { listPostingAccounts, saveSocialDraft, publishSocialPost, unscheduleSocialPost, deleteSocialPost, listSocialPosts, getSocialPost, listListingChoices, type PostingAccount, type SocialPostView } from './posts';
export { runSocialPublishing, SOCIAL_PUBLISH_BATCH, type SocialPublishReport, type SocialWorkerDeps } from './worker';
export { draftSocialCaption, SOCIAL_CAPTION_FEATURE, MAX_CAPTION_INSTRUCTION, type CaptionDrafter } from './draft';
export { parseSignedRequest, deleteMetaUserData } from './data-deletion';
export { signSocialUpload, socialStorageConfigured, SocialStorageError } from './storage';
export { tiktokCreatorInfo, type TikTokCreatorInfo } from './tiktok-info';
export { signSocialRead, describeSocialObject } from './storage';
// ADR 0135: conversations and replies, for the Communication Centre.
export { listSocialConversations, getSocialConversation, sendSocialReply, markSocialRead, replyMode, SOCIAL_REPLY_WINDOW_MS, MAX_SOCIAL_REPLY_BYTES, type SocialConversationRow, type SocialConversationView, type ReplyMode } from './replies';
