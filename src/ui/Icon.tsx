import {
  AlarmClock, Anchor, AppWindow, Calculator, CalendarCheck, Archive, Bell, BellOff, BookOpen, Briefcase, Bug, Calendar, Camera, ChartColumn, Check, Clock, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain,
  CloudSnow, CloudSun, Code, Coffee, Compass, Cpu, Database, Dumbbell, File, Flag, Flame, Folder, Gamepad2, GitBranch, Globe, GraduationCap, Headphones, Heart, House, Inbox,
  Image, Info, Key, Lamp, Landmark, Laptop, LayoutGrid, Lightbulb, Link, ListChecks, Lock, Mail, Map as MapIcon, MessageCircle, Mic, Monitor, Moon, Music, Palette, Phone,
  Crosshair, Hammer, TrainFront, Play, Plug, Power, Printer, Radar, Rocket, Rss, Send, Server, Settings, Share2, ShoppingCart, Smartphone, Sofa, Sparkles, Star, StickyNote, Sun, Target, Terminal, Timer,
  TriangleAlert, Trophy, SkipBack, SkipForward, Video, Volume2, Wallet, Waves, Wifi, Wrench, Zap, type LucideIcon,
  Clipboard, GlassWater, Goal, Ship, Hourglass, Images, NotebookPen, Repeat, School, SquareCheck, Sunrise,
  Activity, AudioLines, Bed, Blocks, BookHeart, Braces, CalendarRange, CloudUpload, CreditCard, Disc3, FerrisWheel, Film, Fish, FolderKanban, Gauge, GitPullRequest, Grid2x2, Library, Milestone, Package, PiggyBank, Scale, Smile, Sprout, SquareKanban, TrendingUp, Users, Utensils,
} from 'lucide-react'

export const ICONS: Record<string, LucideIcon> = {
  zap: Zap, anchor: Anchor, 'alarm-clock': AlarmClock, calculator: Calculator, 'calendar-check': CalendarCheck, terminal: Terminal, code: Code, 'git-branch': GitBranch, bug: Bug, database: Database, server: Server, cpu: Cpu, globe: Globe, link: Link, 'app-window': AppWindow,
  laptop: Laptop, monitor: Monitor, smartphone: Smartphone, folder: Folder, file: File, archive: Archive, 'book-open': BookOpen, 'graduation-cap': GraduationCap, briefcase: Briefcase,
  calendar: Calendar, clock: Clock, timer: Timer, target: Target, 'list-checks': ListChecks, 'sticky-note': StickyNote, mail: Mail, inbox: Inbox, 'message-circle': MessageCircle, send: Send,
  phone: Phone, video: Video, mic: Mic, camera: Camera, image: Image, music: Music, headphones: Headphones, 'volume-2': Volume2, play: Play, bell: Bell, 'bell-off': BellOff,
  palette: Palette, 'layout-grid': LayoutGrid, lamp: Lamp, lightbulb: Lightbulb, sun: Sun, moon: Moon, sparkles: Sparkles, star: Star, heart: Heart, flame: Flame, trophy: Trophy,
  flag: Flag, compass: Compass, map: MapIcon, radar: Radar, landmark: Landmark, waves: Waves, rocket: Rocket, house: House, sofa: Sofa, coffee: Coffee, dumbbell: Dumbbell,
  'gamepad-2': Gamepad2, 'shopping-cart': ShoppingCart, wallet: Wallet, 'chart-column': ChartColumn, printer: Printer, wrench: Wrench, settings: Settings, key: Key, lock: Lock,
  'skip-back': SkipBack, 'skip-forward': SkipForward, plug: Plug, power: Power, wifi: Wifi, 'share-2': Share2,
  cloud: Cloud, 'cloud-sun': CloudSun, 'cloud-fog': CloudFog, 'cloud-drizzle': CloudDrizzle, 'cloud-rain': CloudRain, 'cloud-snow': CloudSnow, 'cloud-lightning': CloudLightning,
  clipboard: Clipboard, 'glass-water': GlassWater, goal: Goal, ship: Ship, hourglass: Hourglass, images: Images, 'notebook-pen': NotebookPen, repeat: Repeat, school: School, 'square-check': SquareCheck, sunrise: Sunrise,
  activity: Activity, 'audio-lines': AudioLines, bed: Bed, blocks: Blocks, 'book-heart': BookHeart, braces: Braces, 'calendar-range': CalendarRange, 'cloud-upload': CloudUpload, 'credit-card': CreditCard, 'disc-3': Disc3, 'ferris-wheel': FerrisWheel, film: Film, fish: Fish, 'folder-kanban': FolderKanban,
  gauge: Gauge, 'git-pull-request': GitPullRequest, 'grid-2x2': Grid2x2, library: Library, milestone: Milestone, package: Package, 'piggy-bank': PiggyBank, scale: Scale, smile: Smile, sprout: Sprout, 'square-kanban': SquareKanban, 'trending-up': TrendingUp, users: Users, utensils: Utensils,
  rss: Rss, crosshair: Crosshair, hammer: Hammer, train: TrainFront, info: Info, check: Check, 'triangle-alert': TriangleAlert,
}

/** Draws a built-in icon, an emoji, or a small uploaded picture. */
export function Icon({ name, size = 18, stroke = 2 }: { name: string; size?: number; stroke?: number }) {
  const C = Object.hasOwn(ICONS, name) ? ICONS[name] : null
  if (C) return <C size={size} strokeWidth={stroke} aria-hidden />
  if (name.startsWith('data:')) return <img src={name} alt="" width={size} height={size} style={{ borderRadius: size / 5, objectFit: 'cover' }} />
  return <span aria-hidden style={{ fontSize: size * 0.95, lineHeight: 1 }}>{name}</span>
}
