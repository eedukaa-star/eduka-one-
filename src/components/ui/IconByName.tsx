import {
  BadgeCheck,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CreditCard,
  Heart,
  LayoutDashboard,
  LifeBuoy,
  MapPin,
  Package,
  Plug,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Truck,
  UserCircle,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type { NavItem } from '../../types/domain';

interface IconByNameProps {
  name: NavItem['iconName'];
  className?: string;
}

export function IconByName({ name, className = 'h-[18px] w-[18px]' }: IconByNameProps) {
  switch (name) {
    case 'LayoutDashboard':
      return <LayoutDashboard className={className} />;
    case 'Store':
      return <Store className={className} />;
    case 'BadgeCheck':
      return <BadgeCheck className={className} />;
    case 'Building2':
      return <Building2 className={className} />;
    case 'Briefcase':
      return <Briefcase className={className} />;
    case 'MapPin':
      return <MapPin className={className} />;
    case 'UserPlus':
      return <UserPlus className={className} />;
    case 'Package':
      return <Package className={className} />;
    case 'ShoppingBag':
      return <ShoppingBag className={className} />;
    case 'ShoppingCart':
      return <ShoppingCart className={className} />;
    case 'Receipt':
      return <Receipt className={className} />;
    case 'Truck':
      return <Truck className={className} />;
    case 'CreditCard':
      return <CreditCard className={className} />;
    case 'Wallet':
      return <Wallet className={className} />;
    case 'Users':
      return <Users className={className} />;
    case 'BarChart3':
      return <BarChart3 className={className} />;
    case 'ShieldCheck':
      return <ShieldCheck className={className} />;
    case 'Plug':
      return <Plug className={className} />;
    case 'Bell':
      return <Bell className={className} />;
    case 'Heart':
      return <Heart className={className} />;
    case 'LifeBuoy':
      return <LifeBuoy className={className} />;
    case 'UserCircle':
      return <UserCircle className={className} />;
    case 'Settings':
      return <Settings className={className} />;
    default:
      return <LayoutDashboard className={className} />;
  }
}
