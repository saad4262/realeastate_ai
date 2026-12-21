export {
  registerAgencySchema,
  slugifyAgency,
  type RegisterAgencyInput,
} from './register-schema';
export {
  registerAgency,
  AlreadyMemberError,
  type RegisteringAccount,
  type RegisterAgencyResult,
} from './register-agency';
export {
  agencyNotificationRecipients,
  type NotificationRecipient,
} from './notification-recipients';
export {
  AGENCY_HOST_JOB_KIND,
  agencyHostHandler,
  agencyNameBySlug,
  enqueueAgencyHost,
  enqueueMissingAgencyHosts,
  hostProvisionerFromEnv,
  vercelProvisioner,
  wildcardProvisioner,
  HostProvisionError,
  type HostProvisioner,
} from './host';
/** ADR 0113: the host rules live in @repo/auth (middleware is edge); re-exported for packages that only see core. */
export { agencyHostBase, agencyOrigin, isAllowedAgencySlug } from '@repo/auth/agency-host';
export { agencyAddressSchema, agencyProfile, setAgencyAddress, AgencyProfileError } from './profile';
