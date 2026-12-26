// Page-by-page guided tours. Each tour belongs to one role and one page (path pattern) and spotlights elements
// marked with data-tour="…". A step whose element isn't on screen (e.g. the sidebar on a phone) is shown as a
// centred card instead, so every tour works at every screen size.
export type Step = { target?: string; title: string; body: string; tip?: string };
export type TourDef = { id: string; role: "student" | "teacher" | "admin" | "any"; also?: string[]; path: string; match: RegExp; title: string; summary: string; icon: string; steps: Step[] };

const shellStudent: Step[] = [
  { target: "nav", title: "Your map of Upwise", body: "Every part of Upwise lives here: homework, practice, courses, your planner and your pet. The highlighted item is where you are now." },
  { target: "hud", title: "Streak, coins and level", body: "Do a little every day to grow your streak. Finishing work earns coins (spend them in the pet shop) and XP to level up." },
  { target: "guide", title: "Need a hand later?", body: "Press Guide on any page to replay its walkthrough, or open the list of all guides." },
];
const shellStaff: Step[] = [
  { target: "nav", title: "Navigation", body: "Everything you need is in this sidebar, grouped by task. On phones, use the bar at the bottom and More." },
  { target: "notifications", title: "Notifications", body: "Submissions, messages and reminders arrive here. The red badge shows how many are unread." },
  { target: "guide", title: "Guides on every page", body: "Press Guide on any page to replay its walkthrough or browse all the guides." },
];

export const TOURS: TourDef[] = [
  // ───────── student
  { id: "s-home", role: "student", path: "/", match: /^\/$/, title: "Welcome to your study room", summary: "Homework that's due, your week, new marks and your pet.", icon: "home", steps: [
    { title: "Hi! This is your home base", body: "Each day starts here. It shows only what matters today: homework that's due and your next classes." },
    { target: "home-hero", title: "Today at a glance", body: "What to start with today, and how your pet is doing." },
    { target: "home-week", title: "The week so far", body: "Lessons and deadlines, day by day. Tap a day in the small month to see what's on it." },
    { target: "home-due", title: "Due soon", body: "Homework with the nearest deadlines. Red means overdue, so start with those." },
    { target: "home-classes", title: "Your month", body: "Dots mark lessons and deadlines. Pick a day to see it. Your next lessons are listed below, with a button to join online ones." },
    ...shellStudent,
  ] },
  { id: "s-homework", role: "student", path: "/homework", match: /^\/homework$/, title: "Homework", summary: "See everything you've been set and hand work in.", icon: "note", steps: [
    { target: "page-header", title: "All your homework", body: "Everything your teachers have set, from every class, in one list." },
    { target: "hw-filters", title: "Filter the list", body: "Switch between work to do, work you've handed in and work that's been marked." },
    { target: "hw-list", title: "Open a piece of work", body: "Each card shows the class, due date and status. Open one to read the brief and start.", tip: "Marked work shows your score and your teacher's feedback." },
  ] },
  { id: "s-homework-detail", role: "student", path: "/homework", match: /^\/homework\/[^/]+$/, title: "Doing a homework task", summary: "Read the brief, answer and hand in.", icon: "note", steps: [
    { target: "page-header", title: "The task", body: "The title, class and due date. The status chip tells you where it's up to." },
    { target: "hw-brief", title: "Read the brief", body: "Your teacher's instructions and any attached files. Read these before you start." },
    { target: "hw-submit", title: "Answer and hand in", body: "Write your answers or upload your work here, then press Hand in. You can save a draft and come back.", tip: "Once marked, your feedback appears on this page." },
  ] },
  { id: "s-write", role: "student", path: "/homework", match: /^\/write\/[^/]+$/, title: "Essay writer", summary: "Write, save and hand in essays.", icon: "pencil", steps: [
    { target: "write-editor", title: "Your writing page", body: "Type your essay here. It saves automatically as you go." },
    { target: "write-tools", title: "Formatting and word count", body: "Use the toolbar for headings, bold, lists and highlights. Keep an eye on the word count." },
    { target: "write-submit", title: "Hand it in", body: "When you're happy, hand it in. Timed essays hand themselves in when the time runs out." },
  ] },
  { id: "s-activities", role: "student", path: "/activities", match: /^\/activities$/, title: "Practice games", summary: "Quizzes and games your teachers made for you.", icon: "puzzle", steps: [
    { target: "page-header", title: "Practice", body: "Quick games and quizzes to practise what you've learned. They're great before a test." },
    { target: "act-week", title: "Start here", body: "The timetable picks one stop for you, from the lesson you have this week." },
    { target: "act-list", title: "Follow the map", body: "Each topic is a stage and each game is a stop. One star opens the next stop, and a boss level closes the stage.", tip: "A new stage opens when your tutor teaches its first lesson." },
    { target: "act-view", title: "Or use the game shelf", body: "The shelf lists the same games as cards, with your stars and best scores. Play as many times as you like." },
  ] },
  { id: "s-play", role: "student", path: "/activities", match: /^\/play\/[^/]+$/, title: "Playing a game", summary: "How practice games work.", icon: "play", steps: [
    { target: "play-stage", title: "Let's play", body: "Answer each question to move on. You'll see straight away if you were right, with the correct answer if not." },
    { title: "Mistakes are useful", body: "Questions you get wrong are saved to your Mistake notebook so you can try them again later." },
  ] },
  { id: "s-courses", role: "student", path: "/courses", match: /^\/courses$/, title: "Your courses", summary: "The classes you're enrolled in.", icon: "book", steps: [
    { target: "page-header", title: "Your courses", body: "Every class you're in, with your teacher and how far through the course you are." },
    { target: "course-list", title: "Open a course", body: "Inside a course you'll find its lessons, materials and homework." },
  ] },
  { id: "s-course", role: "student", path: "/courses", match: /^\/courses\/[^/]+$/, title: "Inside a course", summary: "Lessons, materials and homework for one class.", icon: "book", steps: [
    { target: "page-header", title: "Course home", body: "Everything for this class in one place." },
    { title: "Lessons and materials", body: "Scroll through the lessons to find notes, slides and files your teacher shared, and the homework for each one." },
  ] },
  { id: "s-materials", role: "student", path: "/materials", match: /^\/materials$/, title: "Materials", summary: "Notes, slides and files from your teachers.", icon: "file", steps: [
    { target: "page-header", title: "Study materials", body: "All the notes, slides and links your teachers have shared." },
    { target: "mat-list", title: "Open a file", body: "Tap one to read it here. Use the search box to find something quickly." },
  ] },
  { id: "s-planner", role: "student", path: "/planner", match: /^\/planner$/, title: "Planner", summary: "Plan your own study goals.", icon: "flag", steps: [
    { target: "page-header", title: "Your planner", body: "Set your own study goals and tick them off. Your planner is private to you." },
    { target: "planner-add", title: "Add a goal", body: "Type what you want to do and when. Small, specific goals work best." },
    { target: "planner-list", title: "Tick things off", body: "Check a goal when it's done. Finished goals count towards your daily streak." },
  ] },
  { id: "s-mistakes", role: "student", path: "/mistakes", match: /^\/mistakes$/, title: "Mistake notebook", summary: "Practise questions you got wrong.", icon: "target", steps: [
    { target: "page-header", title: "Learn from mistakes", body: "Questions you got wrong in games and quizzes are collected here automatically." },
    { target: "mist-list", title: "Review and retry", body: "Look at the right answer, then try again. Once you've got one right, mark it as learned." },
  ] },
  { id: "s-grades", role: "student", path: "/grades", match: /^\/grades$/, title: "Grades", summary: "Your marks for every class.", icon: "chart", steps: [
    { target: "page-header", title: "Your grades", body: "Marks for work your teachers have released, by class." },
    { target: "grades-list", title: "See the details", body: "Each row shows the score and the date it was marked. Open a piece of work to read the feedback." },
  ] },
  { id: "s-journey", role: "student", path: "/journey", match: /^\/journey$/, title: "Your journey", summary: "Levels, streaks and badges.", icon: "map", steps: [
    { target: "page-header", title: "Your learning journey", body: "Your progress over time: level, XP, streak and the badges you've earned." },
    { target: "journey-map", title: "Badges and milestones", body: "Each badge shows how to earn it. Locked ones are still waiting for you." },
    { target: "journey-missions", title: "Today's missions", body: "Small goals for today. Finish them, then claim your coins and XP here.", tip: "Missions refresh every day." },
  ] },
  { id: "s-pet", role: "student", path: "/pet", match: /^\/pet$/, title: "Your pet's room", summary: "Care for your pet, dress them up and decorate.", icon: "paw", steps: [
    { target: "pet-stage", title: "Meet your pet", body: "Feed it once a day. The label and the message under the room always tell you how it feels and what to do next." },
    { title: "Food comes from learning", body: "Homework, lessons and practice earn food. Feed your pet several days in a row to win coins and extra meals.", tip: "Going away? Give your pet a break so your streak is safe." },
    { target: "pet-tabs", title: "Care, wardrobe and room", body: "Care: feed and play. Wardrobe: looks, a cap, collars and badges. Room: choose the wall, floor and furniture." },
    { target: "pet-shop-link", title: "Get more items", body: "Spend the coins you earn from studying in the shop." },
  ] },
  { id: "s-shop", role: "student", path: "/pet/shop", match: /^\/pet\/shop$/, title: "Pet shop", summary: "Spend coins on food, outfits and furniture.", icon: "bag", steps: [
    { target: "shop-wallet", title: "Your coins", body: "Coins come from homework, practice and daily missions." },
    { target: "shop-cats", title: "Browse by type", body: "Tap a picture to see food and toys, things to wear, or furniture for the room." },
    { target: "shop-grid", title: "Try it, then buy it", body: "Tap an item to see it in your room or on your pet. If you like it, buy it with your coins." },
  ] },
  { id: "s-calendar", role: "student", path: "/calendar", match: /^\/calendar$/, title: "Calendar", summary: "Your lessons and deadlines.", icon: "calendar", steps: [
    { target: "cal-views", title: "Month, week or day", body: "Switch views and step through dates with the arrows." },
    { target: "cal-grid", title: "Lessons and deadlines", body: "Your classes and due dates appear here. Tap a lesson for its time and join link, or to ask your tutor to move it." },
  ] },
  { id: "s-messages", role: "student", path: "/messages", match: /^\/messages/, title: "Messages", summary: "Talk with your teachers.", icon: "mail", steps: [
    { target: "msg-threads", title: "Conversations", body: "Your conversations with teachers. Unread ones are highlighted." },
    { target: "msg-compose", title: "Send a message", body: "Start a new conversation or reply in the open one." },
  ] },
  { id: "s-announcements", role: "student", path: "/announcements", match: /^\/announcements$/, title: "Announcements", summary: "News from your teachers and centre.", icon: "pin", steps: [
    { target: "page-header", title: "Noticeboard", body: "Important news from your teachers and the centre: changes, events and reminders." },
  ] },
  { id: "s-feedback", role: "student", path: "/feedback", match: /^\/feedback$/, title: "Send feedback", summary: "Tell the administrator, with a picture.", icon: "idea", steps: [
    { target: "page-header", title: "Send feedback", body: "Say what's wrong or what would help, and add a picture if you like. Only the administrator can read it." },
  ] },
  { id: "s-settings", role: "student", path: "/settings", match: /^\/settings$/, title: "Settings", summary: "Your account, password and display.", icon: "gear", steps: [
    { target: "page-header", title: "Make Upwise yours", body: "Change your password, language, night mode, larger text and reduced motion here." },
  ] },

  // ───────── teacher
  { id: "t-home", role: "teacher", also: ["admin"], path: "/teach", match: /^\/teach$/, title: "Your teaching day", summary: "Today's lessons and what needs marking.", icon: "home", steps: [
    { title: "Welcome to your desk", body: "This page shows what matters today: your lessons, work waiting to be marked and quick ways to create things." },
    { target: "t-today", title: "Your month", body: "Dots mark lessons and deadlines. Pick a day to see it, or look below for what you teach next." },
    { target: "t-marking", title: "Waiting for you", body: "Submissions that need marking or reviewing. Start with the oldest.", tip: "AI suggestions are drafts. Nothing reaches students until you release it." },
    { target: "t-quick", title: "Common jobs", body: "Write a progress report, add a student or set homework. The Create button at the top has the rest." },
    ...shellStaff,
  ] },
  { id: "t-classes", role: "teacher", also: ["admin"], path: "/teach/classes", match: /^\/teach\/classes$/, title: "Classes", summary: "Your classes and students.", icon: "users", steps: [
    { target: "page-header", title: "Your classes", body: "Groups and one-to-one students. Give a class a weekly time, or book each lesson when it suits you both." },
    { target: "cls-list", title: "Open a class", body: "Inside you'll find the roster, lessons, homework and each student's progress." },
  ] },
  { id: "t-class", role: "teacher", also: ["admin"], path: "/teach/classes", match: /^\/teach\/classes\/[^/]+$/, title: "Inside a class", summary: "Roster, lessons and homework for one class.", icon: "users", steps: [
    { target: "page-header", title: "Class home", body: "The class roster, its lessons and the homework you've set." },
    { title: "Students", body: "Open a student to see their grades, submissions and attendance." },
  ] },
  { id: "t-assignments", role: "teacher", also: ["admin"], path: "/teach/assignments", match: /^\/teach\/assignments$/, title: "Homework & marking", summary: "Set homework and mark submissions.", icon: "check", steps: [
    { target: "page-header", title: "Homework & marking", body: "Everything you've set, with how many students have handed in and what still needs marking." },
    { target: "asg-new", title: "Set new homework", body: "Create a task with instructions, files, questions and a due date, then publish it to a class." },
    { target: "asg-list", title: "Track and mark", body: "Open a task to see who's handed in, mark their work and release grades.", tip: "Drafts are only visible to you until you publish." },
  ] },
  { id: "t-assignment-editor", role: "teacher", also: ["admin"], path: "/teach/assignments/new", match: /^\/teach\/assignments\/(new|[^/]+\/edit)$/, title: "Creating homework", summary: "Build a task and publish it.", icon: "edit", steps: [
    { target: "page-header", title: "Build a task", body: "Give it a title and pick the class it's for." },
    { title: "Instructions, questions and marks", body: "Add the brief, attach files, add questions and set the marks. You can link an answer key for AI-assisted marking." },
    { title: "Save or publish", body: "Save as a draft to finish later, or publish to send it to the class straight away." },
  ] },
  { id: "t-assignment", role: "teacher", also: ["admin"], path: "/teach/assignments", match: /^\/teach\/assignments\/[^/]+(\/marking)?$/, title: "A homework task", summary: "Submissions, marking and release.", icon: "clipboard", steps: [
    { target: "page-header", title: "Task overview", body: "The task details, deadline and how the class is doing." },
    { title: "Students tab", body: "See each student's status. Open a submission to mark it, then release the grade when it's ready." },
  ] },
  { id: "t-marking", role: "teacher", also: ["admin"], path: "/teach/assignments", match: /^\/teach\/submissions\/[^/]+$/, title: "Marking a submission", summary: "Check answers, give feedback and release.", icon: "check", steps: [
    { target: "page-header", title: "One student's work", body: "The student's answers alongside the marks available." },
    { title: "Marks and feedback", body: "Enter a mark for each question and add comments. AI suggestions are shown for you to accept or change." },
    { title: "Release to student", body: "When you're happy, release it. The student sees their grade and your feedback." },
  ] },
  { id: "t-answer-keys", role: "teacher", also: ["admin"], path: "/teach/answer-keys", match: /^\/teach\/answer-keys$/, title: "Answer keys", summary: "Upload keys for AI-assisted marking.", icon: "lock", steps: [
    { target: "page-header", title: "Answer keys", body: "Upload a marking scheme once and reuse it. Students never see answer keys." },
    { title: "Upload and check", body: "Upload a file or photo; Upwise reads it into questions and answers for you to check and confirm." },
    { title: "Where each key is used", body: "Every key shows its homework or activity. Copies are kept together as versions, with the current one marked." },
  ] },
  { id: "t-materials", role: "teacher", also: ["admin"], path: "/teach/materials", match: /^\/teach\/materials$/, title: "Materials", summary: "Share notes, slides and links.", icon: "file", steps: [
    { target: "page-header", title: "Your library", body: "Notes, slides, worksheets and links you share with classes." },
    { title: "Upload and share", body: "Upload a file or add a link, then choose which classes can see it." },
  ] },
  { id: "t-activities", role: "teacher", also: ["admin"], path: "/teach/activities", match: /^\/teach\/activities$/, title: "Practice activities", summary: "Make games and quizzes for practice.", icon: "puzzle", steps: [
    { target: "page-header", title: "Practice activities", body: "Games and quizzes students can play as often as they like." },
    { title: "Create one", body: "Write questions yourself or generate them from a topic or material, then publish to a class." },
    { title: "Find and tidy", body: "Activities sit in folders by course and topic. Search or filter them, or tick several to publish, move or archive together." },
    { title: "Quest map", body: "Published games line up as a map for each class. Open Quest map to change the order or the score needed." },
  ] },
  { id: "t-quest-map", role: "teacher", also: ["admin"], path: "/teach/quest-map", match: /^\/teach\/quest-map$/, title: "Quest map", summary: "How games line up as a path for each class.", icon: "map", steps: [
    { target: "quest-stops", title: "The stops", body: "The games you published for a topic, in the order students meet them. Drag one to move it, or take it off the map and keep it on the shelf." },
    { target: "quest-settings", title: "The rules", body: "Choose the score that opens the next stop, and whether each stage ends with a boss level." },
    { target: "quest-maps", title: "More than one map", body: "Give a set of topics its own named map, with its own score and rules." },
    { target: "quest-preview", title: "See it as a student", body: "Open the map as a new student or as one of yours. Nothing you do there is saved." },
    { target: "quest-people", title: "Where everyone is", body: "See each student's place in the stage. Stuck student? Open their next stop." },
  ] },
  { id: "t-activity", role: "teacher", also: ["admin"], path: "/teach/activities", match: /^\/teach\/activities\/[^/]+$/, title: "Editing an activity", summary: "Questions, settings and publishing.", icon: "edit", steps: [
    { target: "page-header", title: "Your activity", body: "Edit the questions, choose the game type and preview it as a student." },
    { title: "Publish", body: "Publish it to a class when it's ready. Results appear here as students play." },
  ] },
  { id: "t-gradebook", role: "teacher", also: ["admin"], path: "/teach/gradebook", match: /^\/teach\/gradebook/, title: "Gradebook", summary: "Every grade for a class.", icon: "chart", steps: [
    { target: "page-header", title: "Gradebook", body: "Pick a class to see every student's marks for every task in one table." },
  ] },
  { id: "t-assistant", role: "teacher", also: ["admin"], path: "/teach/assistant", match: /^\/teach\/assistant$/, title: "AI assistant", summary: "Plan lessons and write questions faster.", icon: "sparkle", steps: [
    { target: "page-header", title: "Your teaching assistant", body: "Ask for lesson plans, question ideas, explanations or feedback wording." },
    { title: "Always your call", body: "Check what it suggests before using it. Nothing is sent to students automatically." },
  ] },
  { id: "t-lesson", role: "teacher", also: ["admin"], path: "/teach/classes", match: /^\/teach\/lessons\/[^/]+$/, title: "A lesson", summary: "Attendance, feedback and notes.", icon: "school", steps: [
    { target: "page-header", title: "Lesson page", body: "Everything about one lesson. You can move or cancel it from here." },
    { title: "Attendance and feedback", body: "Mark who came, then add what went well and what to do next for each student. Students see that; private notes stay with you." },
    { title: "It all feeds the report", body: "What you write here is gathered into the student's progress report later." },
  ] },
  { id: "t-students", role: "teacher", also: ["admin"], path: "/teach/students", match: /^\/teach\/students$/, title: "Students", summary: "Everyone you teach.", icon: "users", steps: [
    { target: "page-header", title: "Your students", body: "Everyone you teach, one-to-one or in a group, with attendance, homework and their next lesson." },
    { target: "stu-list", title: "Open a student", body: "See their progress, book lessons, message them or write a report." },
  ] },
  { id: "t-student", role: "teacher", also: ["admin"], path: "/teach/students", match: /^\/teach\/students\/[^/]+$/, title: "Student profile", summary: "One student's progress.", icon: "users", steps: [
    { target: "page-header", title: "Student profile", body: "Marks, lessons, work and reports for this student. Book lessons or start a progress report from here." },
  ] },
  { id: "t-insights", role: "teacher", also: ["admin"], path: "/teach/insights", match: /^\/teach\/insights$/, title: "Insights", summary: "How a class is doing.", icon: "trend", steps: [
    { target: "page-header", title: "Insights", body: "Pick a class to see how marks and attendance are moving, which topics are hard and who needs a hand." },
  ] },
  { id: "t-reports", role: "teacher", also: ["admin"], path: "/teach/reports", match: /^\/teach\/reports$/, title: "Progress reports", summary: "Reports for parents.", icon: "file", steps: [
    { target: "page-header", title: "Progress reports", body: "Choose a student and any dates. Upwise gathers attendance, homework, results and your feedback into a report." },
    { title: "Check it, then send it", body: "Edit the wording, then download a PDF, share a private link or email it to a parent. Reports can be in English or Chinese." },
  ] },
  { id: "t-report", role: "teacher", also: ["admin"], path: "/teach/reports", match: /^\/teach\/reports\/[^/]+$/, title: "Editing a report", summary: "Review, download and share.", icon: "file", steps: [
    { target: "page-header", title: "Your draft", body: "The wording was drafted from this student's records. Change anything; it saves as you type." },
    { title: "Download or share", body: "Download a PDF, or share a link that you can switch off at any time." },
  ] },
  { id: "t-calendar", role: "teacher", path: "/calendar", match: /^\/calendar$/, title: "Calendar", summary: "Your teaching schedule.", icon: "calendar", steps: [
    { target: "cal-views", title: "Views and dates", body: "Switch between month, week and day, and step through dates." },
    { target: "cal-grid", title: "Lessons", body: "Tap a lesson to see details, move it, or cancel just that one." },
  ] },
  { id: "t-messages", role: "teacher", path: "/messages", match: /^\/messages/, title: "Messages", summary: "Talk with students and staff.", icon: "mail", steps: [
    { target: "msg-threads", title: "Conversations", body: "Messages from students and colleagues." },
    { target: "msg-compose", title: "Reply or start one", body: "Write a reply, or start a new conversation." },
  ] },
  { id: "t-announcements", role: "teacher", path: "/announcements", match: /^\/announcements$/, title: "Announcements", summary: "Post news to your classes.", icon: "pin", steps: [
    { target: "page-header", title: "Announcements", body: "Post news to one class or all of them. Students are notified straight away." },
  ] },
  { id: "t-feedback", role: "teacher", path: "/feedback", match: /^\/feedback$/, title: "Send feedback", summary: "Tell the administrator, with a picture.", icon: "idea", steps: [
    { target: "page-header", title: "Send feedback", body: "Say what's wrong or what would help, and add a picture if you like. Only the administrator can read it." },
  ] },
  { id: "t-settings", role: "teacher", path: "/settings", match: /^\/settings$/, title: "Settings", summary: "Account and display preferences.", icon: "gear", steps: [
    { target: "page-header", title: "Settings", body: "Change your password, language and display preferences." },
  ] },

  // ───────── admin
  { id: "a-home", role: "admin", path: "/admin", match: /^\/admin$/, title: "Centre overview", summary: "How the centre is doing at a glance.", icon: "home", steps: [
    { title: "Welcome, admin", body: "This is the control room for your centre: people, courses, timetable, fees and reports." },
    { target: "a-stats", title: "Key numbers", body: "Students, teachers, classes and activity this week." },
    { target: "a-actions", title: "Common jobs", body: "Add people, create courses and check the timetable from here." },
    ...shellStaff,
  ] },
  { id: "a-users", role: "admin", path: "/admin/users", match: /^\/admin\/users$/, title: "People", summary: "Add and manage accounts.", icon: "users", steps: [
    { target: "page-header", title: "Everyone at your centre", body: "Students, teachers and admins. Search, filter by role, or archive people who have left." },
    { target: "users-add", title: "Add a person", body: "Create an account or send an invite link. New people set their own password.", tip: "Edit someone to disable or delete their account. Deleting can't be undone." },
  ] },
  { id: "a-courses", role: "admin", path: "/admin/courses", match: /^\/admin\/courses$/, title: "Courses & classes", summary: "Set up courses, classes and enrolments.", icon: "school", steps: [
    { target: "page-header", title: "Courses & classes", body: "A course is the subject; a class is a group of students with a teacher and schedule." },
    { title: "Create and enrol", body: "Create a course, add classes to it, assign a teacher and enrol students." },
  ] },
  { id: "a-timetable", role: "admin", path: "/admin/timetable", match: /^\/admin\/timetable$/, title: "Timetable", summary: "The whole centre's schedule.", icon: "calendar", steps: [
    { target: "page-header", title: "Centre timetable", body: "Every lesson across the centre. Clashes for rooms and teachers are flagged." },
  ] },
  { id: "a-fees", role: "admin", path: "/admin/fees", match: /^\/admin\/fees$/, title: "Fees", summary: "Track invoices and payments.", icon: "coin", steps: [
    { target: "page-header", title: "Fees", body: "Record fees and payments and see who still owes.", tip: "Recorded something by mistake? Under By student, open Payments received, select the payments and delete them." },
  ] },
  { id: "a-feedback", role: "admin", path: "/admin/feedback", match: /^\/admin\/feedback$/, title: "Feedback", summary: "What students and tutors have told you.", icon: "idea", steps: [
    { target: "page-header", title: "Feedback", body: "Read each one, look at its picture and mark it as sorted. The sender sees that you have." },
  ] },
  { id: "a-try", role: "admin", path: "/admin/try", match: /^\/admin\/try$/, title: "Try as tutor or student", summary: "See Upwise as your tutors and students do.", icon: "eye", steps: [
    { target: "page-header", title: "Try as tutor or student", body: "Open the sample tutor or the sample student. A bar at the top brings you back here." },
  ] },
  { id: "a-reports", role: "admin", path: "/admin/reports", match: /^\/admin\/reports$/, title: "Reports", summary: "Attendance, grades and engagement.", icon: "chart", steps: [
    { target: "page-header", title: "Reports", body: "See attendance, grades and engagement across the centre, and export them." },
  ] },
  { id: "a-settings", role: "admin", path: "/admin/settings", match: /^\/admin\/settings$/, title: "Centre settings", summary: "Name, terms, AI and email setup.", icon: "gear", steps: [
    { target: "page-header", title: "Centre settings", body: "Your centre's name and details, terms, AI marking options and email setup." },
  ] },
  { id: "a-audit", role: "admin", path: "/admin/audit", match: /^\/admin\/audit$/, title: "Audit & system", summary: "Who did what, and system health.", icon: "shield", steps: [
    { target: "page-header", title: "Audit & system", body: "A log of important changes and the health of background jobs." },
  ] },
  { id: "a-calendar", role: "admin", path: "/calendar", match: /^\/calendar$/, title: "Calendar", summary: "Your schedule.", icon: "calendar", steps: [
    { target: "cal-views", title: "Views and dates", body: "Switch between month, week and day, and step through dates." },
    { target: "cal-grid", title: "Lessons", body: "Tap a lesson to see its details." },
  ] },
  { id: "a-messages", role: "admin", path: "/messages", match: /^\/messages/, title: "Messages", summary: "Talk with staff and students.", icon: "mail", steps: [
    { target: "msg-threads", title: "Conversations", body: "Your conversations." },
    { target: "msg-compose", title: "Reply or start one", body: "Write a reply, or start a new conversation." },
  ] },
  { id: "a-announcements", role: "admin", path: "/announcements", match: /^\/announcements$/, title: "Announcements", summary: "Post centre-wide news.", icon: "pin", steps: [
    { target: "page-header", title: "Announcements", body: "Post news to the whole centre or to specific classes." },
  ] },
  { id: "a-settings-me", role: "admin", path: "/settings", match: /^\/settings$/, title: "Your settings", summary: "Account and display preferences.", icon: "gear", steps: [
    { target: "page-header", title: "Settings", body: "Change your password, language and display preferences." },
  ] },
];

export function tourFor(role: string, path: string): TourDef | null {
  return TOURS.find((t) => (t.role === role || t.also?.includes(role)) && t.match.test(path)) ?? null;
}
