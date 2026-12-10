export const queryKeys = {
  kycApplications: ['kycApplications'] as const,
  kycStatistics: ['kycStatistics'] as const,
  kycApplication: (applicationId: string) => ['kycApplication', applicationId] as const,
  kycApplicationHistory: (userId: string) => ['kycApplication', userId, 'history'] as const,
};