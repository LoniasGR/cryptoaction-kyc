import { ApplicationComponent } from '@/components/pages/admin-page/application/admin-user-application';
import { createFileRoute } from '@tanstack/react-router';
import { readContract } from 'wagmi/actions';
import { ABI } from '@/config/contract';
import { config } from '@/config/wagmi';
import { ETHEREUM_DATA } from '@/config/vars';
import { fetchKYCApplicationByBlockchainId, fetchKYCApplications } from '#/api/kyc';

export const Route = createFileRoute('/_authenticated/_wallet-connected/admin/$address')({
  validateSearch: (search: Record<string, unknown>) => {
    if (search.applicationId === undefined && search.chainVersion === undefined) {
      return { applicationId: undefined, chainVersion: undefined };
    }
    const applicationId = Number(search.applicationId);
    const chainVersion = String(search.chainVersion);
    if (!Number.isSafeInteger(applicationId) || applicationId < 1 || !/^\d+$/.test(chainVersion)) {
      throw new Error('Invalid application identifier.');
    }
    return { applicationId, chainVersion };
  },
  loaderDeps: ({ search }) => search,
  loader: async ({ context: { wagmiConnection }, params: { address }, deps }) => {
    const onChain = await readContract(config, {
      address: ETHEREUM_DATA.contractAddress, 
      abi: ABI,
      functionName: 'getAllKycApplications',
      account: wagmiConnection?.address,
    });
    const dbApplications = await fetchKYCApplications();

    const dbApplication = deps.applicationId === undefined
      ? await fetchKYCApplicationByBlockchainId(address)
      : dbApplications.find((item) => item.id === deps.applicationId);
    if (!dbApplication || dbApplication.blockchainAddress.toLowerCase() !== address.toLowerCase()) {
      throw new Error('The stored application does not belong to this wallet.');
    }
    const digest = `0x${dbApplication.digest}`.toLowerCase();
    const matchingOnChain = onChain.filter(
      (item) => item.user.toLowerCase() === address.toLowerCase() && item.digest.toLowerCase() === digest,
    );
    const matchingStored = dbApplications.filter(
      (item) => item.blockchainAddress.toLowerCase() === address.toLowerCase() && item.digest.toLowerCase() === dbApplication.digest.toLowerCase(),
    );
    const application = matchingOnChain[0];
    if (matchingOnChain.length !== 1 || matchingStored.length !== 1 || !application
      || (deps.chainVersion !== undefined && application.version.toString() !== deps.chainVersion)) {
      throw new Error('The on-chain application cannot be uniquely matched to the stored application.');
    }
    return { application, dbApplication };
  },
  component: ApplicationComponent,
});
