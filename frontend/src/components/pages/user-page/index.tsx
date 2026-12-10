import { Button } from "#/components/ui/button";
import { HttpError } from "@/api/base";
import { fetchMyApplication } from "@/api/kyc";
import { useAuth } from "@/auth/authProvider";
import { Card } from "@/components/ui/card";
import { ABI } from "@/config/contract";
import { queryKeys } from "@/config/queryKeys";
import { ETHEREUM_DATA } from "@/config/vars";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useConnection, useReadContract } from "wagmi";
import { LoadingPage } from "../loading-page";
import { UserApplication } from "./user-application";
import { UserProfile } from "./user-profile";
import { UserHistory } from "./user-history";

export function UserPage() {
    const [historyRevision, setHistoryRevision] = useState(0);
    const [viewHistory, setViewHistory] = useState(false);

    return (
        <div className="bg-muted h-[110vh] flex-col items-start justify-center">
            <div className="pt-10 justify-center flex sm:flex-col md:flex-row gap-4">
                <CurrentApplication onSubmitted={() => setHistoryRevision((revision) => revision + 1)} />
            </div>
            <div className="pt-10 justify-center flex sm:flex-col md:flex-row gap-4">
                <Button onClick={() => setViewHistory((prev) => !prev)}>
                    {viewHistory ? "Hide History" : "View History"}
                </Button>
            </div>
            <div className="pb-10 justify-center flex sm:flex-col md:flex-row gap-4">
                {viewHistory && <UserHistory key={historyRevision} />}
            </div>
        </div>
    );
}

function CurrentApplication({ onSubmitted }: { onSubmitted: () => void }) {
    const auth = useAuth();
    const { address } = useConnection();
    const [renewing, setRenewing] = useState(false);

    const { data: hasKYCApplication, isLoading: kycLoading, isError: isKycError, error: kycErrorMessage, refetch:
        refetchOnChain } =
        useReadContract({ abi: ABI, address: ETHEREUM_DATA.contractAddress, functionName: 'haveApplied', account: address });

    const query = useQuery({
        queryKey: [...queryKeys.kycApplication(auth.userInfo!.sub), address],
        queryFn: () => fetchMyApplication(address!),
        enabled: !!address,
        retry: false,
    });
    if (query.isLoading || kycLoading) {
        return (<LoadingPage />);
    }
    if (query.isError && query.error instanceof HttpError && query.error?.status === 404 && !isKycError) {
        return (
            <>
                {hasKYCApplication && <p>This wallet already has on-chain applications. A transfer does not automatically revoke previous approvals.</p>}
                <UserApplication onSubmitted={async () => { await refetchOnChain(); onSubmitted(); }} />
            </>
        );
    }
    if (query.isError || isKycError) {
        return (
            <div className="flex items-center justify-center align-center">
                <Card className="p-4 mt-10 w-sm">
                    <p>An error occurred while fetching your KYC application.</p>
                    {query.isError && `Error fetching your application data: ${query.error?.message}`}
                    {isKycError && `Error fetching the on-chain KYC application: ${JSON.stringify(kycErrorMessage)}`}
                    <Button onClick={() => window.location.reload()}>Retry</Button>
                </Card>
            </div>
        );
    }
    if ((!hasKYCApplication && query.data) || (hasKYCApplication && !query.data)) {
        return (
            <>
                <p>Data inconsistency detected between on-chain and off-chain KYC application.</p>
                <p>{`On-chain hasKYCApplication: ${hasKYCApplication}, Off-chain query data: ${JSON.stringify(query.data)}`}</p>
            </>
        );
    }
    if (renewing) {
        return <UserApplication onSubmitted={async () => { await refetchOnChain(); setRenewing(false); onSubmitted(); }} />;
    }
    return (
        <UserProfile setRenewing={setRenewing} />
    );
}