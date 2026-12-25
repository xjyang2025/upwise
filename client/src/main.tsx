import "@fontsource-variable/nunito";
import { watchTables } from "./lib/tables";
import "@fontsource-variable/atkinson-hyperlegible-next";
import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./styles/grid.scss";
import "./index.css";
import { AuthProvider, useAuth } from "./lib/auth";
import { LangProvider, currentLang } from "./lib/i18n";
import { api } from "./lib/api";
import { registerServiceWorker } from "./lib/install";
import { Shell } from "./components/Shell";
import { Spinner, ToastProvider } from "./components/ui";
import { Cover } from "./components/Scenery";
import { TourProvider } from "./components/Tour";
import { ApiError } from "./lib/api";
import { useT } from "./lib/i18n";

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: true, retry: (n, e) => !(e instanceof ApiError && [401, 403, 404].includes(e.status)) && n < 2 } } });
(window as any).__refreshMe = () => qc.invalidateQueries({ queryKey: ["me"] });

const L = (f: () => Promise<any>, name = "default"): React.ComponentType<any> => lazy(() => f().then((m) => ({ default: m[name] })));
// common
const Login = L(() => import("./pages/common/Auth"), "Login");
const Register = L(() => import("./pages/common/Auth"), "Register");
const Forgot = L(() => import("./pages/common/Auth"), "Forgot");
const ResetPassword = L(() => import("./pages/common/Auth"), "ResetPassword");
const Onboarding = L(() => import("./pages/common/Onboarding"));
const Settings = L(() => import("./pages/common/Settings"));
const Messages = L(() => import("./pages/common/Messages"));
const Announcements = L(() => import("./pages/common/Announcements"));
const Calendar = L(() => import("./pages/common/Calendar"));
const MaterialView = L(() => import("./pages/common/MaterialView"));
// student
const StudentHome = L(() => import("./pages/student/Home"));
const Courses = L(() => import("./pages/student/Courses"), "Courses");
const CourseDetail = L(() => import("./pages/student/Courses"), "CourseDetail");
const Homework = L(() => import("./pages/student/Homework"), "HomeworkList");
const HomeworkDetail = L(() => import("./pages/student/Homework"), "HomeworkDetail");
const HomeworkPreview = L(() => import("./pages/student/Homework"), "HomeworkPreview");
const Write = L(() => import("./pages/student/Write"));
const Activities = L(() => import("./pages/student/Activities"));
const Boss = L(() => import("./pages/student/Boss"));
const Play = L(() => import("./pages/student/Play"));
const Materials = L(() => import("./pages/student/Materials"));
const Planner = L(() => import("./pages/student/Planner"));
const Mistakes = L(() => import("./pages/student/Mistakes"));
const Grades = L(() => import("./pages/student/Grades"));
const Journey = L(() => import("./pages/student/Journey"));
const PetHome = L(() => import("./pages/student/Pet"), "PetHome");
const Shop = L(() => import("./pages/student/Shop"), "Shop");
const Adopt = L(() => import("./pages/student/Pet"), "Adopt");
// teacher
const TeachHome = L(() => import("./pages/teacher/Home"));
const Classes = L(() => import("./pages/teacher/Classes"), "Classes");
const ClassDetail = L(() => import("./pages/teacher/Classes"), "ClassDetail");
const LessonDetail = L(() => import("./pages/teacher/Lesson"));
const TMaterials = L(() => import("./pages/teacher/Materials"));
const AnswerKeys = L(() => import("./pages/teacher/AnswerKeys"), "AnswerKeys");
const AnswerKeyReview = L(() => import("./pages/teacher/AnswerKeys"), "AnswerKeyReview");
const TAssignments = L(() => import("./pages/teacher/Assignments"), "Assignments");
const AssignmentEditor = L(() => import("./pages/teacher/AssignmentEditor"));
const AssignmentDetail = L(() => import("./pages/teacher/Assignments"), "AssignmentDetail");
const Marking = L(() => import("./pages/teacher/Marking"));
const TActivities = L(() => import("./pages/teacher/Activities"), "TeacherActivities");
const TQuestMap = L(() => import("./pages/teacher/QuestMap"));
const TQuestPreview = L(() => import("./pages/teacher/QuestPreview"));
const ActivityEditor = L(() => import("./pages/teacher/Activities"), "ActivityEditor");
const Gradebook = L(() => import("./pages/teacher/Gradebook"));
const StudentProfile = L(() => import("./pages/teacher/StudentProfile"));
const Students = L(() => import("./pages/teacher/Students"));
const Insights = L(() => import("./pages/teacher/Insights"));
const ProgressReports = L(() => import("./pages/teacher/Reports"), "Reports");
const ReportEditor = L(() => import("./pages/teacher/Reports"), "ReportEditor");
const SharedReport = L(() => import("./pages/common/SharedReport"));
const Payments = L(() => import("./pages/teacher/Payments"));
const Assistant = L(() => import("./pages/teacher/Assistant"));
const Landing = L(() => import("./pages/common/Landing"));
// admin
const AdminHome = L(() => import("./pages/admin/Home"));
const Users = L(() => import("./pages/admin/Users"));
const AdminCourses = L(() => import("./pages/admin/Courses"));
const Timetable = L(() => import("./pages/admin/Timetable"));
const TryIt = L(() => import("./pages/admin/TryIt"));
const AdminFeedback = L(() => import("./pages/admin/Feedback"));
const Feedback = L(() => import("./pages/common/Feedback"));
const Fees = L(() => import("./pages/admin/Fees"));
const Reports = L(() => import("./pages/admin/Reports"));
const AdminSettings = L(() => import("./pages/admin/Settings"));
const Audit = L(() => import("./pages/admin/Audit"));

function Gate({ roles, children }: { roles?: string[]; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (user.must_change_password && loc.pathname !== "/settings") return <Navigate to="/settings" replace />;
  const needsWelcome = user.role !== "admin" && !user.onboarded && !user.must_change_password;
  if (needsWelcome && loc.pathname !== "/welcome") return <Navigate to="/welcome" replace />;
  if (!needsWelcome && loc.pathname === "/welcome") return <Navigate to="/" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  if (user.role === "student" && user.onboarded && !user.must_change_password && !user.has_pet && loc.pathname !== "/adopt") return <Navigate to="/adopt" replace />;
  return <>{children}</>;
}
/** Applies the signed-in user's saved language and saves changes back to their prefs. */
function LangBridge({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const persist = React.useCallback((l: string) => { if (user) api.patch("/auth/prefs", { lang: l }).then(() => qc.invalidateQueries({ queryKey: ["me"] })).catch(() => {}); }, [user]);
  // The language picked before signing in (or on this device) becomes the account's choice if it has none yet.
  const initial = user && !user.prefs?.lang ? currentLang() : undefined;
  React.useEffect(() => { if (user && !user.prefs?.lang) persist(initial!); }, [user?.id, user?.prefs?.lang]); // eslint-disable-line react-hooks/exhaustive-deps
  return <LangProvider serverLang={user?.prefs?.lang ?? initial} onPersist={persist}>{children}</LangProvider>;
}
registerServiceWorker();
watchTables();

function HomeRedirect() {
  const { user } = useAuth();
  if (user?.role === "teacher") return <Navigate to="/teach" replace />;
  if (user?.role === "admin") return <Navigate to={(user as any).teaches ? "/teach" : "/admin"} replace />;
  return <StudentHome />;
}

/** The front page: visitors meet Upwise first; anyone signed in goes straight to their own home. The installed app opens on sign-in. */
function Front() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return window.matchMedia("(display-mode: standalone)").matches ? <Navigate to="/login" replace /> : <Landing />;
  return <Gate><Shell><HomeRedirect /></Shell></Gate>;
}

function App() {
  const S = ["student"], T = ["teacher", "admin"], A = ["admin"];
  const r = (path: string, el: React.ReactNode, roles?: string[]) => <Route key={path} path={path} element={<Gate roles={roles}><Shell>{el}</Shell></Gate>} />;
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<Forgot />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/r/:token" element={<SharedReport />} />
        <Route path="/welcome" element={<Gate roles={["student", "teacher"]}><Onboarding /></Gate>} />
        <Route path="/adopt" element={<Gate roles={S}><Adopt /></Gate>} />
        <Route path="/" element={<Front />} />
        {r("/settings", <Settings />)}
        {r("/messages", <Messages />)}
        {r("/messages/:id", <Messages />)}
        {r("/announcements", <Announcements />)}
        {r("/calendar", <Calendar />)}
        {r("/materials/:id", <MaterialView />)}
        {r("/courses", <Courses />, S)}
        {r("/courses/:id", <CourseDetail />, S)}
        {r("/homework", <Homework />, S)}
        {r("/homework/:id", <HomeworkDetail />, S)}
        {r("/write/:id", <Write />, S)}
        {r("/activities", <Activities />, S)}
        {r("/play/:id", <Play />, S)}
        {r("/boss/:classId/:stage", <Boss />, S)}
        {r("/materials", <Materials />, S)}
        {r("/planner", <Planner />, S)}
        {r("/mistakes", <Mistakes />, S)}
        {r("/grades", <Grades />, S)}
        {r("/journey", <Journey />, S)}
        {r("/pet", <PetHome />, S)}
        {r("/pet/shop", <Shop />, S)}
        {r("/teach", <TeachHome />, T)}
        {r("/teach/classes", <Classes />, T)}
        {r("/teach/classes/:id", <ClassDetail />, T)}
        {r("/teach/lessons/:id", <LessonDetail />, T)}
        {r("/teach/materials", <TMaterials />, T)}
        {r("/teach/answer-keys", <AnswerKeys />, T)}
        {r("/teach/answer-keys/:id", <AnswerKeyReview />, T)}
        {r("/teach/assignments", <TAssignments />, T)}
        {r("/teach/assignments/new", <AssignmentEditor />, T)}
        {r("/teach/assignments/:id", <AssignmentDetail />, T)}
        {r("/teach/assignments/:id/edit", <AssignmentEditor />, T)}
        {r("/teach/assignments/:id/preview", <HomeworkPreview />, T)}
        {r("/teach/assignments/:id/marking", <AssignmentDetail initialTab="students" />, T)}
        {r("/teach/submissions/:id", <Marking />, T)}
        {r("/teach/activities", <TActivities />, T)}
        {r("/teach/quest-map", <TQuestMap />, T)}
        {r("/teach/quest-map/preview", <TQuestPreview />, T)}
        {r("/teach/activities/:id", <ActivityEditor />, T)}
        {r("/teach/activities/:id/preview", <Play preview />, T)}
        {r("/teach/gradebook", <Gradebook />, T)}
        {r("/teach/gradebook/:classId", <Gradebook />, T)}
        {r("/teach/students", <Students />, T)}
        {r("/teach/insights", <Insights />, T)}
        {r("/teach/reports", <ProgressReports />, T)}
        {r("/teach/reports/:id", <ReportEditor />, T)}
        {r("/teach/students/:id", <StudentProfile />, T)}
        {r("/teach/assistant", <Assistant />, T)}
        {r("/teach/payments", <Payments />, T)}
        {r("/feedback", <Feedback />, ["student", "teacher"])}
        {r("/admin", <AdminHome />, A)}
        {r("/admin/try", <TryIt />, A)}
        {r("/admin/feedback", <AdminFeedback />, A)}
        {r("/admin/users", <Users />, A)}
        {r("/admin/courses", <AdminCourses />, A)}
        {r("/admin/timetable", <Timetable />, A)}
        {r("/admin/fees", <Fees />, A)}
        {r("/admin/reports", <Reports />, A)}
        {r("/admin/settings", <AdminSettings />, A)}
        {r("/admin/audit", <Audit />, A)}
        <Route path="/me" element={<Navigate to="/journey" replace />} />
        <Route path="/learn" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Gate><Shell><NotFound /></Shell></Gate>} />
      </Routes>
    </Suspense>
  );
}
const NotFound = () => { const t = useT(); return (
  <div className="card mx-auto mt-6 max-w-xl overflow-hidden text-center">
    <Cover className="!rounded-none !border-0 flex h-40 items-end justify-center"><img src="/art/pet/cat_siamese.webp" alt="" className="mb-2 h-28" /></Cover>
    <div className="p-8"><h1 className="h1">{t("Page not found")}</h1><p className="mt-2 text-muted">{t("That link doesn't go anywhere. Try the menu.")}</p><a href="/" className="btn btn-primary mt-5">{t("Go home")}</a></div>
  </div>
); };

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <ToastProvider><AuthProvider><LangBridge><TourProvider><App /></TourProvider></LangBridge></AuthProvider></ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
