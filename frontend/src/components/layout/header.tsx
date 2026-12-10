import { useAuth } from "@/auth/authProvider";
import { Button } from "@/components/ui/button";
import {
  NavigationMenu,
  NavigationMenuIndicator,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
import { Link } from "@tanstack/react-router";
import { useConnection } from "wagmi";

function Header() {
  const { isAuthenticated, login, logout } = useAuth();
    const { address } = useConnection();
    
  return (
    <NavigationMenu className="min-h-(--header-height) w-full max-w-none border-b bg-background flex justify-between">
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuLink asChild className={navigationMenuTriggerStyle()}>
            <Button variant="link"><Link to="/">CryptoAction KYC Application</Link></Button>
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
      <NavigationMenuList>
        { isAuthenticated && address && (
        <NavigationMenuItem>
          <NavigationMenuLink asChild className={navigationMenuTriggerStyle()}>
            <Button variant="link"><Link to="/wallet" search={{ redirect: undefined }}>Wallet</Link></Button>
            </NavigationMenuLink>
        </NavigationMenuItem>
        )}
        <NavigationMenuItem>
          <NavigationMenuLink asChild className={navigationMenuTriggerStyle()}>
            {isAuthenticated ? (
                <Button variant="link" onClick={() => logout({ redirectUri: window.location.origin })}>Logout</Button>
            ) : (
              <Button variant="link" onClick={() => login()}>Login</Button>
            )}
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
      <NavigationMenuIndicator />
    </NavigationMenu>
  );
}

export default Header;
