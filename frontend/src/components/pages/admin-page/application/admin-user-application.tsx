import { generateFileUrl } from '@/api/file';
import { ApplicationStatusBadge } from '@/components/application-status-badge';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { queryKeys } from '@/config/queryKeys';
import { decideKYCOnChain, calculateGasPrice } from '@/services/kyc';
import { KYCStatus, type KYCStatusType } from '@/types/kyc';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useLoaderData, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { useConnection } from 'wagmi';

// Pending decision describes the button that the admin has clicked but has not yet confirmed.
type ApprovalDecision = 'approve' | 'reject' | null;

function ApplicationComponent() {
  const { application, dbApplication } = useLoaderData({ from: "/_authenticated/_wallet-connected/admin/$address" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { address: adminAddress } = useConnection();
  const [gasPrice, setGasPrice] = useState<bigint | null>(null);
  const [approvalDecision, setApprovalDecision] = useState<ApprovalDecision>(null);

  const status: KYCStatusType = application.status;
  const calculateGas = async (decision: 'approve' | 'reject') => {
    const gp = await calculateGasPrice(application.user, application.version, decision === 'approve', adminAddress!);
    setGasPrice(gp);
  };


  const mutation = useMutation({
    mutationFn: async (decision: 'approve' | 'reject') => {
      if (!application.user) {
        throw new Error('Blockchain address for this application is not known yet');
      }
      await decideKYCOnChain(application.user, application.version, decision === 'approve', adminAddress!);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.kycApplication(application.user) }),
      ]);
      navigate({ to: '/admin' });
    },
    onError: (error) => {
      toast.error(`Failed to submit KYC decision: ${error.message}`);
    },
    onSettled: () => setApprovalDecision(null),
  });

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
            <Button hidden={application.status === KYCStatus.PENDING} variant="default" onClick={async () => { setApprovalDecision('approve'); await calculateGas('approve');  }}>Approve</Button>
            <Button hidden={application.status !== KYCStatus.PENDING} variant="default" onClick={async () => { setApprovalDecision('approve'); await calculateGas('approve');  }}>Approve</Button>
            <Button hidden={application.status !== KYCStatus.PENDING} variant="destructive" onClick={async () => { setApprovalDecision('reject');await calculateGas('reject');  }}>Reject</Button>
            <Link to="/admin" className={buttonVariants({ variant: "secondary", className: "mt-auto" })}>Back</Link>

          </CardContent>
        </Card>
      </div>
      <ConfirmDialog
        open={approvalDecision !== null}
        onOpenChange={(open) => !open && setApprovalDecision(null)}
        title={approvalDecision === 'approve' ? 'Approve application?' : 'Reject application?'}
        description={
          approvalDecision === 'approve'
            ? `This will approve the KYC application for ${dbApplication?.fullName ?? 'this applicant'}. Gas fee estimate: ${gasPrice ?? 'N/A'}`
            : `This will reject the KYC application for ${dbApplication?.fullName ?? 'this applicant'}. Gas fee estimate: ${gasPrice ?? 'N/A'}`
        }
        confirmLabel={approvalDecision === 'approve' ? 'Approve' : 'Reject'}
        confirmVariant={approvalDecision === 'approve' ? 'default' : 'destructive'}
        isLoading={mutation.isPending}
        onConfirm={() => approvalDecision && mutation.mutate(approvalDecision)}
      />
    </div>
  );
}

export { ApplicationComponent };
