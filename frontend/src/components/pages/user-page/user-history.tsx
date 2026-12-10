import { generateFileUrl } from "@/api/file";
import { fetchMyApplicationHistory } from "@/api/kyc";
import { useAuth } from "@/auth/authProvider";
import { ApplicationStatusBadge } from "@/components/application-status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ABI } from "@/config/contract";
import { queryKeys } from "@/config/queryKeys";
import { ETHEREUM_DATA } from "@/config/vars";
import { cryptoaction } from "@/web3/chain";
import { useQuery } from "@tanstack/react-query";
import { useConnection, useReadContract } from "wagmi";

export function UserHistory() {
    const auth = useAuth();
    const { address } = useConnection();
    const history = useQuery({
        queryKey: queryKeys.kycApplicationHistory(auth.userInfo!.sub),
        queryFn: fetchMyApplicationHistory,
    });
    const applications = history.data;
    const hasApplied = useReadContract({
        abi: ABI,
        address: ETHEREUM_DATA.contractAddress,
        functionName: "haveApplied",
        account: address,
        chainId: cryptoaction.id,
        query: { enabled: !!address, refetchOnMount: "always" },
    });
    const onChain = useReadContract({
        abi: ABI,
        address: ETHEREUM_DATA.contractAddress,
        functionName: "getUserApplications",
        args: [address!],
        account: address,
        chainId: cryptoaction.id,
        query: { enabled: !!address && hasApplied.data === true && !hasApplied.isError, refetchOnMount: "always" },
    });

    return (
        <Card className="mx-auto my-6 w-full max-w-6xl">
            <CardHeader>
                <CardTitle>Application history</CardTitle>
                <CardDescription>
                    All applications submitted under your account. Connect each wallet to see its on-chain status.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {history.isLoading && <p>Loading application history...</p>}
                {history.isError && (
                    <div>
                        <p>Failed to load application history: {history.error.message}</p>
                        <Button variant="outline" onClick={() => void history.refetch()}>Retry</Button>
                    </div>
                )}
                {!history.isError && history.data?.length === 0 && <p>No applications yet.</p>}
                {hasApplied.isError && (
                    <div>
                        <p>Failed to check the connected wallet: {hasApplied.error.message}</p>
                        <Button variant="outline" onClick={() => void hasApplied.refetch()}>Retry</Button>
                    </div>
                )}
                {onChain.isError && (
                    <div>
                        <p>Failed to load on-chain history: {onChain.error.message}</p>
                        <Button variant="outline" onClick={() => void onChain.refetch()}>Retry</Button>
                    </div>
                )}
                {!history.isError && applications && applications.length > 0 && (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Application</TableHead>
                                <TableHead>Version</TableHead>
                                <TableHead>Wallet</TableHead>
                                <TableHead>Submitted</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Active</TableHead>
                                <TableHead>Document</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {applications.map((application) => {
                                const wallet = application.blockchainAddress.toLowerCase();
                                const connected = address?.toLowerCase() === wallet;
                                const digest = `0x${application.digest}`.toLowerCase();
                                const storedMatches = applications.filter(
                                    (item) => item.blockchainAddress.toLowerCase() === wallet
                                        && `0x${item.digest}`.toLowerCase() === digest,
                                );
                                const chainMatches = onChain.data?.filter(
                                    (item) => item.user.toLowerCase() === wallet
                                        && item.digest.toLowerCase() === digest,
                                ) ?? [];
                                const verified = connected && !hasApplied.isError && !onChain.isError
                                    && !hasApplied.isFetching && !onChain.isFetching
                                    && storedMatches.length === 1 && chainMatches.length === 1;
                                const chainApplication = verified ? chainMatches[0] : undefined;
                                let statusMessage = "Unavailable";
                                if (!connected) {
                                    statusMessage = "Connect this wallet";
                                } else if (hasApplied.isFetching || onChain.isFetching) {
                                    statusMessage = "Loading...";
                                } else if (!hasApplied.isError && !onChain.isError && hasApplied.data === false) {
                                    statusMessage = "No on-chain application";
                                } else if (!hasApplied.isError && !onChain.isError && onChain.data) {
                                    statusMessage = storedMatches.length > 1 || chainMatches.length > 1
                                        ? "Ambiguous match"
                                        : "No matching on-chain application";
                                }
                                return (
                                    <TableRow key={application.id}>
                                        <TableCell>{application.id}</TableCell>
                                        <TableCell>{application.version}</TableCell>
                                        <TableCell>{application.blockchainAddress}</TableCell>
                                        <TableCell>{new Date(application.submittedAt).toLocaleString()}</TableCell>
                                        <TableCell>
                                            {chainApplication
                                                ? <ApplicationStatusBadge status={chainApplication.status} />
                                                : statusMessage}
                                        </TableCell>
                                        <TableCell>{chainApplication ? (chainApplication.active ? "Yes" : "No") : "Unavailable"}</TableCell>
                                        <TableCell>
                                            <Button variant="link" onClick={() => window.open(generateFileUrl(application.idFileHash), "_blank")}>
                                                View
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                )}
            </CardContent>
        </Card>
    );
}
