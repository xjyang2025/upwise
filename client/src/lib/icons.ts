// The interface icon set: Lucide line icons (ISC licence), addressed by the names the app has always used.
// Only the icons listed here end up in the bundle. `DUO` icons get a soft wash inside their closed shape.
import { List,
  Archive, Award, ArrowRight, ArrowLeft, Backpack, BadgeCheck, BarChart3, Bell, BookOpen, Bookmark, Brain, Calculator, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronUp, EyeOff, LayoutGrid, CircleHelp, ClipboardCheck, ClipboardList, Clock, Coins,
  Copy, Download, Ellipsis, Eye, FileText, Fish, Flag, Flame, FlaskConical, FolderOpen, Gamepad2, Globe, GraduationCap, Heart, House, Image, Inbox, Info, Key, KeyRound, Languages, Layers, Leaf, Lightbulb, Link2, Lock, LogOut, Mail, Map as MapIcon,
  Megaphone, Menu, MessageCircle, Moon, Monitor, Music, NotebookPen, Palette, PawPrint, Pencil, PenLine, Pin, Play, Plus, Puzzle, RefreshCw, RotateCcw, Rocket, School, Search, Send, Settings, Shield, Shirt, ShoppingBag, Sofa, Sparkles,
  Sprout, Star, Sun, Swords, Target, TentTree, Trash2, TrendingDown, TrendingUp, Printer, Share2, CalendarPlus, CalendarClock, UserPlus, HeartPulse, Droplets, Bone, Stethoscope, PauseCircle, Gift, Phone, Quote, TriangleAlert, Trophy, Upload, Users, Video, Pause, Maximize, Volleyball, X, Zap, type LucideIcon,
  GripVertical,
} from "lucide-react";

export const ICON: Record<string, LucideIcon> = { list: List, grid: LayoutGrid, stack: Layers,
  help: CircleHelp, home: House, map: MapIcon, sword: Swords, swords: Swords, calendar: CalendarDays, bag: ShoppingBag, paw: PawPrint, medal: Award, target: Target, bell: Bell, book: BookOpen, chart: BarChart3, gear: Settings,
  users: Users, star: Star, coin: Coins, coin_stack: Coins, heart: Heart, bolt: Zap, flame: Flame, moon: Moon, sun: Sun, check: Check, done: CheckCircle2, lock: Lock, chest: Backpack, flag: Flag, clock: Clock, puzzle: Puzzle, fish: Fish, ball: Volleyball,
  sparkle: Sparkles, shield: Shield, plus: Plus, close: X, arrow: ArrowRight, back: ArrowLeft, play: Play, replay: RotateCcw, pin: Pin, file: FileText, note: ClipboardList, hanger: Shirt, sofa: Sofa, logout: LogOut, menu: Menu,
  upload: Upload, edit: PenLine, trash: Trash2, eye: Eye, rocket: Rocket, globe: Globe, archive: Archive, search: Search, image: Image, video: Video, vpause: Pause, full: Maximize, link: Link2, screen: Monitor, school: School, alert: TriangleAlert, info: Info,
  refresh: RefreshCw, pencil: Pencil, inbox: Inbox, download: Download, chevron: ChevronDown, more: Ellipsis, trophy: Trophy, mail: Mail, send: Send, clipboard: ClipboardCheck, key: Key, answer: KeyRound, leaf: Leaf, sprout: Sprout, cards: Layers,
  up: ChevronUp, grip: GripVertical, eyeoff: EyeOff, shelf: LayoutGrid,
  copy: Copy, gamepad: Gamepad2, brain: Brain, trend: TrendingUp, chat: MessageCircle, megaphone: Megaphone, notebook: NotebookPen, folder: FolderOpen, idea: Lightbulb, flask: FlaskConical, calculator: Calculator, language: Languages,
  palette: Palette, music: Music, cap: GraduationCap, camp: TentTree, bookmark: Bookmark, badge: BadgeCheck, trenddown: TrendingDown, print: Printer, share: Share2, book_lesson: CalendarPlus, move: CalendarClock, adduser: UserPlus, pulse: HeartPulse, water: Droplets, bone: Bone, clinic: Stethoscope, pause: PauseCircle, gift: Gift, phone: Phone, quote: Quote,
};
export const DUO = new Set(["home", "bag", "paw", "medal", "bell", "book", "calendar", "gear", "users", "star", "coin", "heart", "bolt", "flame", "moon", "sun", "lock", "flag", "clock", "puzzle", "fish", "shield", "play", "pin", "file", "note", "hanger", "sofa",
  "trash", "eye", "rocket", "archive", "image", "video", "school", "alert", "info", "pencil", "inbox", "trophy", "mail", "send", "clipboard", "key", "answer", "leaf", "sprout", "cards", "gamepad", "chat", "megaphone", "notebook", "folder", "idea", "flask", "palette", "cap", "badge", "bookmark", "done", "help", "globe", "map", "target", "brain"]);
