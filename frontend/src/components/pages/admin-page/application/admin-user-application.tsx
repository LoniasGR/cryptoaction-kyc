import { generateFileUrl } from '@/api/file';
import { ApplicationStatusBadge } from '@/components/application-status-badge';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { queryKeys } from '@/config/queryKeys';
import { calculateKYCActionGas, decideKYCOnChain, revokeKYCOnChain } from '@/services/kyc';
import { KYCStatus, type KYCStatusType } from '@/types/kyc';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLoaderData, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { useConnection } from 'wagmi';

type KYCAction = 'approve' | 'reject' | 'revoke';

function ApplicationComponent() {
  const { application, dbApplication } = useLoaderData({ from: "/_authenticated/_wallet-connected/admin/$address" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { address: adminAddress } = useConnection();
  const [action, setAction] = useState<KYCAction | null>(null);

  const status: KYCStatusType = application.status;
  const gasEstimate = useQuery({
    queryKey: ['kycActionGas', application.user, application.version.toString(), action, adminAddress],
    queryFn: () => {
      if (!action || !adminAddress) throw new Error('Connect your wallet to estimate gas.');
      return calculateKYCActionGas(application.user, application.version, action, adminAddress);
    },
    enabled: action !== null,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: async (decision: KYCAction) => {
      if (!application.user) {
        throw new Error('Blockchain address for this application is not known yet');
      }
      if (!adminAddress) {
        throw new Error('Connect your wallet before submitting a blockchain transaction.');
      }
      if (decision === 'revoke') {
        await revokeKYCOnChain(application.user, application.version, adminAddress);
      } else {
        await decideKYCOnChain(application.user, application.version, decision === 'approve', adminAddress);
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.kycApplication(application.user) }),
        queryClient.invalidateQueries({ queryKey: ['readContract'] }),
      ]);
      navigate({ to: '/admin' });
    },
    onError: (error) => {
      toast.error(`Failed to submit KYC action: ${error.message}`);
    },
    onSettled: () => setAction(null),
  });

  const actionLabel = action === 'approve' ? 'Approve' : action === 'reject' ? 'Reject' : 'Revoke';
  const gasDescription = gasEstimate.isError
    ? `Gas estimate unavailable: ${gasEstimate.error.message}`
    : gasEstimate.data !== undefined
      ? `Estimated gas: ${gasEstimate.data} units`
      : 'Estimating gas...';

  return (
    <div className="bg-muted h-[94vh] flex items-start justify-center">
      <div className="pt-10 justify-center flex sm:flex-col md:flex-row gap-4">
        <Card className="min-w-xs max-w-md lg:min-w-lg sm:min-w-sm">
          <CardAction>
            <ApplicationStatusBadge className="ml-7" status={status} />
          </CardAction>
          <CardHeader className="text-center">
            <CardTitle>Application Details - {dbApplication?.id}- Version {dbApplication?.version}</CardTitle>
            <CardDescription>
              <p><span className="font-bold">Applicant:</span> {dbApplication!.fullName} | <span className="font-bold">Submitted at:</span> {new Date(dbApplication!.submittedAt).toLocaleDateString()} {new Date(dbApplication!.submittedAt).toLocaleTimeString()}</p>
              <p className="mt-5"><span className="font-bold">Wallet Address:</span> {dbApplication!.blockchainAddress}</p>
            </CardDescription>
          </CardHeader>
          <CardContent className="mt-5 flex flex-col gap-2">
            <p className="font-heading text-base font-medium pb-2">Documents</p>
            <Button variant="default" className="w-full"
              onClick={() => window.open(generateFileUrl(dbApplication!.idFileHash), '_blank')}>View ID File</Button>
          </CardContent>
        </Card>
        <Card className="min-w-xs max-w-md lg:min-w-3xs sm:min-w-xs">
          <CardHeader className="text-center">
            <CardTitle>Decision Panel</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 min-h-35 lg:min-h-50">
            {application.status === KYCStatus.PENDING && (
              <>
                <Button variant="default" onClick={() => setAction('approve')}>Approve</Button>
                <Button variant="destructive" onClick={() => setAction('reject')}>Reject</Button>
              </>
            )}
            {application.active && (
              <Button variant="destructive" onClick={() => setAction('revoke')}>Revoke</Button>
            )}
            <Link to="/admin" className={buttonVariants({ variant: "secondary", className: "mt-auto" })}>Back</Link>

          </CardContent>
        </Card>
      </div>
      <ConfirmDialog
        open={action !== null}
        onOpenChange={(open) => !open && !mutation.isPending && setAction(null)}
        title={`${actionLabel} application?`}
        description={`This will ${action} the KYC application for ${dbApplication?.fullName ?? 'this applicant'}. ${gasDescription}`}
        confirmLabel={actionLabel}
        confirmVariant={action === 'approve' ? 'default' : 'destructive'}
        isLoading={mutation.isPending}
        onConfirm={() => action && mutation.mutate(action)}
      />
    </div>
  );
}

export { ApplicationComponent };
