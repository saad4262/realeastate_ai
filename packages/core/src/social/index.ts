export { verifyMetaSignature, metaVerifyChallenge, parseMetaWebhook, type SocialEvent, type SocialPlatform } from './webhook';
export { SocialError, listAvailablePages, connectPage, disconnectPage, listConnectedPages, type AvailablePage, type ConnectedPage, type SocialDeps } from './pages';
export { ingestSocialEvents, listSocialMessages, listContactSocialMessages, linkSocialIdentity, SOCIAL_INTENTS, type SocialIntent, type SocialMessageRow } from './inbox';
export { runSocialUnderstanding, socialIntentAnswerSchema, SOCIAL_UNDERSTAND_FEATURE, type SocialClassifier, type SocialIntentAnswer, type SocialUnderstandReport } from './understand';
