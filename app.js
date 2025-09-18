document.addEventListener('DOMContentLoaded', () => {

    // --- UTILITIES ---
    const getTodayDateString = () => {
        const today = new Date();
        const year = today.getFullYear();
        const month = (today.getMonth() + 1).toString().padStart(2, '0');
        const day = today.getDate().toString().padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const formatDateForDisplay = (dateInput) => {
        if (!dateInput) return 'N/A';
        const dateObj = dateInput.toDate ? dateInput.toDate() : new Date(dateInput);
        if (isNaN(dateObj.getTime())) return 'Invalid Date';
        const day = dateObj.getDate().toString().padStart(2, '0');
        const month = (dateObj.getMonth() + 1).toString().padStart(2, '0');
        const year = dateObj.getFullYear();
        return `${day}-${month}-${year}`;
    };

    const showMessage = (title, text, isSuccess = true) => {
        const modalContainer = document.getElementById('modal-container');
        if (!modalContainer) return;
        const messageModal = document.getElementById('message-modal');
        const messageIcon = messageModal.querySelector('#message-icon');
        const messageTitle = messageModal.querySelector('#message-title');
        const messageText = messageModal.querySelector('#message-text');
        const closeMessageModalBtn = messageModal.querySelector('#close-message-modal');
        messageTitle.textContent = title;
        messageText.textContent = text;
        messageIcon.innerHTML = isSuccess ? '<i class="fas fa-check-circle"></i>' : '<i class="fas fa-times-circle"></i>';
        showModal(messageModal);
        if (!closeMessageModalBtn.hasListener) {
            closeMessageModalBtn.addEventListener('click', hideModals);
            closeMessageModalBtn.hasListener = true;
        }
    };
    window.showMessage = showMessage;

    const showModal = (modalElement) => {
        const modalContainer = document.getElementById('modal-container');
        if (modalContainer) {
            modalContainer.classList.add('show');
            document.querySelectorAll('.modal').forEach(m => m.style.display = 'none');
            modalElement.style.display = 'block';
        }
    };
    window.showModal = showModal;

    const hideModals = () => {
        const modalContainer = document.getElementById('modal-container');
        if (modalContainer) modalContainer.classList.remove('show');
    };
    window.hideModals = hideModals;


    const goToPage = (pageName) => {
        window.location.href = `${pageName}.html`;
    };

    // --- GLOBAL STATE ---
    let allEmployeeData = [];
    let currentAttendanceDate = getTodayDateString();
    let adminLoggedIn = sessionStorage.getItem('isAdminLoggedIn') === 'true';
    let currentlyViewedEmployeeId = null;
    let calendarDate = new Date();

    // --- CALENDAR GENERATION LOGIC ---
    const generateCalendar = (year, month, attendanceHistory, containerPrefix) => {
        const monthYearDisplay = document.getElementById(`${containerPrefix}-cal-month-year-display`);
        const daysGrid = document.getElementById(`${containerPrefix}-cal-days-grid`);
        const summary = document.getElementById(`${containerPrefix}-cal-summary`);

        if (!monthYearDisplay || !daysGrid || !summary) return;

        const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        monthYearDisplay.textContent = `${monthNames[month]} ${year}`;
        daysGrid.innerHTML = '';

        ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(day => {
            daysGrid.innerHTML += `<div class="calendar-day-name">${day}</div>`;
        });

        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const firstDayOfMonth = new Date(year, month, 1).getDay();
        
        let presentCount = 0;
        let absentCount = 0;

        for (let i = 0; i < firstDayOfMonth; i++) {
            daysGrid.innerHTML += `<div class="calendar-date empty"></div>`;
        }

        for (let day = 1; day <= daysInMonth; day++) {
            let statusClass = '';
            const currentDate = new Date(year, month, day);

            const record = attendanceHistory.find(rec => {
                const recDate = new Date(rec.Timestamp);
                return recDate.getDate() === currentDate.getDate() &&
                       recDate.getMonth() === currentDate.getMonth() &&
                       recDate.getFullYear() === currentDate.getFullYear();
            });

            if (record) {
                if (record.Status === 'Present') {
                    statusClass = 'present-day';
                    presentCount++;
                } else if (record.Status === 'Absent') {
                    statusClass = 'absent-day';
                    absentCount++;
                }
            }
            daysGrid.innerHTML += `<div class="calendar-date ${statusClass}">${day}</div>`;
        }
        
        summary.innerHTML = `
            <div class="summary-item">
                <i class="fas fa-check-circle present-icon"></i>
                Present: <strong>${presentCount} days</strong>
            </div>
            <div class="summary-item">
                <i class="fas fa-times-circle absent-icon"></i>
                Absent: <strong>${absentCount} days</strong>
            </div>
        `;
    };

    // --- TRANSACTION HISTORY RENDERER ---
    const renderTransactionHistory = (employee, year, month) => {
        const transactionList = document.getElementById('user-transaction-list');
        if (!transactionList) return;

        transactionList.innerHTML = '';
        let transactions = employee.transactionHistory || [];

        if (year !== 'all') {
            transactions = transactions.filter(t => t.date.getFullYear() === parseInt(year));
        }
        if (month !== 'all') {
            transactions = transactions.filter(t => t.date.getMonth() === parseInt(month));
        }
        
        if (transactions.length > 0) {
            transactions.forEach(t => {
                const li = document.createElement('li');
                li.classList.add('transaction-item', `transaction-${t.type}`);
                li.innerHTML = `
                    <div class="transaction-info">
                        <i class="fas ${t.type === 'payment' ? 'fa-check-circle' : 'fa-arrow-circle-down'}"></i>
                        <div>
                            <span class="transaction-type">${t.type === 'payment' ? 'Salary Paid' : 'Advance Taken'}</span>
                            <span class="transaction-date">${formatDateForDisplay(t.date)}</span>
                        </div>
                    </div>
                    <strong class="transaction-amount">₹${t.amount}</strong>
                `;
                transactionList.appendChild(li);
            });
        } else {
            transactionList.innerHTML = '<li class="transaction-item-empty">No transactions found for this period.</li>';
        }
    };

    // --- FIREBASE CORE FUNCTIONS ---
    const refreshDashboardData = async () => {
        const success = await fetchData();
        if (success && window.location.pathname.includes('dashboard.html')) {
            loadDashboardOverview();
            loadManageEmployees();
            loadAttendanceSystem(currentAttendanceDate);
            loadPayrollSummary();
            if (document.getElementById('salary-advances-content').classList.contains('active')) {
                loadSalaryAdvanceSection();
            }
        }
    };
    
    const fetchData = async () => {
        try {
            const employeeSnapshot = await db.collection('employees').get();
            const employees = employeeSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

            const attendanceSnapshot = await db.collection('attendance').get();
            const allAttendance = attendanceSnapshot.docs.map(doc => doc.data());

            const advanceSnapshot = await db.collection('advances').get();
            const allAdvances = advanceSnapshot.docs.map(doc => doc.data());
            
            const payrollHistorySnapshot = await db.collection('payrollHistory').get();
            const allPayrollHistory = payrollHistorySnapshot.docs.map(doc => doc.data());

            const today = new Date();
            const currentMonth = today.getMonth();
            const currentYear = today.getFullYear();

            allEmployeeData = employees.map(emp => {
                const attendanceHistory = allAttendance
                    .filter(att => att.userId === emp.userId)
                    .map(att => ({ Timestamp: att.date.toDate(), Status: att.status }));

                const transactionHistory = [];
                allAdvances
                    .filter(adv => adv.userId === emp.userId)
                    .forEach(adv => transactionHistory.push({
                        date: adv.date.toDate(),
                        amount: adv.amount,
                        type: 'advance'
                    }));

                allPayrollHistory.forEach(historyDoc => {
                    if (historyDoc.userId === emp.userId && historyDoc.payments && historyDoc.payments.length > 0) {
                        historyDoc.payments.forEach(payment => {
                            transactionHistory.push({
                                date: payment.datePaid.toDate(),
                                amount: payment.amountPaid,
                                type: 'payment'
                            });
                        });
                    }
                });
                transactionHistory.sort((a, b) => b.date - a.date);

                let presentDays = 0;
                let absentDays = 0;
                attendanceHistory.forEach(att => {
                    const recordDate = new Date(att.Timestamp);
                    if (recordDate.getMonth() === currentMonth && recordDate.getFullYear() === currentYear) {
                        if (att.Status === 'Present') presentDays++;
                        else if (att.Status === 'Absent') absentDays++;
                    }
                });
                
                let totalMonthlyAdvance = allAdvances
                    .filter(adv => adv.userId === emp.userId && adv.date.toDate().getMonth() === currentMonth && adv.date.toDate().getFullYear() === currentYear)
                    .reduce((sum, adv) => sum + adv.amount, 0);

                const totalWorkingDays = 30;
                const calculatedSalary = Math.max(0, (emp.baseSalary / totalWorkingDays) * presentDays - totalMonthlyAdvance);

                return {
                    docId: emp.id, userId: emp.userId, name: emp.name, phone: emp.phone,
                    aadhar: emp.aadhar, baseSalary: emp.baseSalary,
                    joiningDate: emp.joiningDate ? emp.joiningDate.toDate() : null,
                    presentDays, absentDays, attendanceHistory, transactionHistory,
                    totalMonthlyAdvance, calculatedSalary
                };
            });
            return true;
        } catch (error) {
            console.error("Error fetching data from Firebase:", error);
            showMessage("Data Error", `Could not load data from Firebase: ${error.message}`, false);
            return false;
        }
    };

    // --- ADMIN & EMPLOYEE LOGIN LOGIC ---
    const handleAdminLogin = () => {
        const adminLoginForm = document.getElementById('admin-login-form');
        if (adminLoginForm) {
            adminLoginForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const password = document.getElementById('admin-password').value;
                if (password === "admin123") {
                    sessionStorage.setItem('isAdminLoggedIn', 'true');
                    goToPage('dashboard');
                } else {
                    showMessage("Access Denied", "The password you entered is incorrect.", false);
                }
                adminLoginForm.reset();
            });
        }
    };
    
    const handleEmployeeLogin = () => {
        const employeeLoginBtn = document.getElementById('employeeLoginBtn');
        const employeeLoginModal = document.getElementById('employee-login-modal');
        const employeeLoginForm = document.getElementById('employee-login-form');
        const closeEmployeeModalBtn = document.getElementById('close-employee-modal');
        const userView = document.getElementById('user-view');
        const loginView = document.getElementById('login-view');
        const userLogoutBtn = document.getElementById('user-logoutBtn');

        if (employeeLoginBtn) employeeLoginBtn.addEventListener('click', () => showModal(employeeLoginModal));
        if (closeEmployeeModalBtn) closeEmployeeModalBtn.addEventListener('click', hideModals);
        if (userLogoutBtn) userLogoutBtn.addEventListener('click', () => {
            sessionStorage.removeItem('currentUserId');
            window.location.href = 'index.html';
        });

        if (employeeLoginForm) {
            employeeLoginForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const employeeIdOrAadhar = document.getElementById('employee-id-input').value.trim();
                hideModals();

                if (!employeeIdOrAadhar) return showMessage("Login Failed", "Please enter your Employee ID or Aadhar Number.", false);
                if (!(await fetchData())) return showMessage("Login Failed", "Could not load employee data. Please try again.", false);

                const loggedInUser = allEmployeeData.find(emp => String(emp.userId) === employeeIdOrAadhar || String(emp.aadhar) === employeeIdOrAadhar);

                if (loggedInUser) {
                    sessionStorage.setItem('currentUserId', loggedInUser.userId);
                    displayUserDashboard(loggedInUser);
                    loginView.classList.remove('active');
                    userView.classList.add('active');
                } else {
                    showMessage("Login Failed", "Employee not found. Please check your ID or Aadhar number.", false);
                }
                employeeLoginForm.reset();
            });
        }

        const storedUserId = sessionStorage.getItem('currentUserId');
        if (storedUserId) {
            fetchData().then(success => {
                if (success) {
                    const loggedInUser = allEmployeeData.find(emp => String(emp.userId) === storedUserId);
                    if (loggedInUser) {
                        displayUserDashboard(loggedInUser);
                        loginView.classList.remove('active');
                        userView.classList.add('active');
                    } else {
                        sessionStorage.removeItem('currentUserId');
                        loginView.classList.add('active');
                    }
                }
            });
        }
    };
    
    const displayUserDashboard = (employee) => {
        document.getElementById('user-name-display').textContent = employee.name;
        document.getElementById('user-id-display').textContent = employee.userId;
        document.getElementById('user-phone-display').textContent = employee.phone;
        document.getElementById('user-aadhar-display').textContent = employee.aadhar;
        document.getElementById('user-base-salary-display').textContent = `₹${employee.baseSalary.toFixed(2)}`;
        document.getElementById('user-present-days').textContent = employee.presentDays;
        document.getElementById('user-absent-days').textContent = employee.absentDays;
        document.getElementById('user-advances-display').textContent = `- ₹${employee.totalMonthlyAdvance.toFixed(2)}`;
        document.getElementById('user-calculated-salary').textContent = `₹${employee.calculatedSalary.toFixed(2)}`;
        
        // ####################################################################
        // ## FIX: Add a safety check before adding the event listener     ##
        // ####################################################################
        const tabButtonsContainer = document.querySelector('.tab-buttons');
        if (tabButtonsContainer) {
            const tabPanels = document.querySelectorAll('.tab-panel');
            tabButtonsContainer.addEventListener('click', (event) => {
                const clickedButton = event.target.closest('.tab-btn');
                if (!clickedButton) return;

                tabButtonsContainer.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
                clickedButton.classList.add('active');
                
                tabPanels.forEach(panel => panel.classList.remove('active'));
                document.getElementById(clickedButton.dataset.tab).classList.add('active');
            });
        }
        // ####################################################################

        calendarDate = new Date(); 
        generateCalendar(calendarDate.getFullYear(), calendarDate.getMonth(), employee.attendanceHistory, 'user');
        
        const prevBtn = document.getElementById('user-cal-prev-month-btn');
        const nextBtn = document.getElementById('user-cal-next-month-btn');

        if (prevBtn && nextBtn) {
            prevBtn.replaceWith(prevBtn.cloneNode(true));
            nextBtn.replaceWith(nextBtn.cloneNode(true));

            document.getElementById('user-cal-prev-month-btn').addEventListener('click', () => {
                calendarDate.setMonth(calendarDate.getMonth() - 1);
                generateCalendar(calendarDate.getFullYear(), calendarDate.getMonth(), employee.attendanceHistory, 'user');
            });
            document.getElementById('user-cal-next-month-btn').addEventListener('click', () => {
                calendarDate.setMonth(calendarDate.getMonth() + 1);
                generateCalendar(calendarDate.getFullYear(), calendarDate.getMonth(), employee.attendanceHistory, 'user');
            });
        }

        const historyYearSelector = document.getElementById('history-year-selector');
        const historyMonthSelector = document.getElementById('history-month-selector');
        
        if (historyYearSelector && historyMonthSelector) {
            const currentYear = new Date().getFullYear();
            historyYearSelector.innerHTML = '<option value="all">All Years</option>';
            for (let i = currentYear; i >= currentYear - 5; i--) {
                historyYearSelector.innerHTML += `<option value="${i}">${i}</option>`;
            }
            
            const updateHistory = () => {
                renderTransactionHistory(employee, historyYearSelector.value, historyMonthSelector.value);
            };
            
            historyYearSelector.addEventListener('change', updateHistory);
            historyMonthSelector.addEventListener('change', updateHistory);

            updateHistory();
        }
    };

    // --- ADMIN DASHBOARD LOGIC ---
    const initializeAdminDashboard = () => {
        if (!adminLoggedIn) return goToPage('admin_login');
        
        const adminLogoutBtn = document.getElementById('adminLogoutBtn');
        if (adminLogoutBtn) adminLogoutBtn.addEventListener('click', () => {
            sessionStorage.removeItem('isAdminLoggedIn');
            goToPage('index');
        });
        const navLinks = document.querySelectorAll('.sidebar-nav a');
        const contentSections = document.querySelectorAll('.content-section');
        const pageTitle = document.getElementById('page-title');
        const menuToggleBtn = document.getElementById('menu-toggle-btn');
        const dashboardWrapper = document.querySelector('.dashboard-wrapper');
        const activateSection = (sectionId, navId, title) => {
            contentSections.forEach(section => section.classList.remove('active'));
            document.getElementById(sectionId).classList.add('active');
            navLinks.forEach(link => link.classList.remove('active'));
            document.getElementById(navId).classList.add('active');
            pageTitle.textContent = title;
            if (window.innerWidth <= 768) dashboardWrapper.classList.remove('sidebar-open');
        };
        const navActions = {
            'nav-dashboard': () => { activateSection('dashboard-overview-content', 'nav-dashboard', 'Dashboard Overview'); loadDashboardOverview(); },
            'nav-employees': () => { activateSection('manage-employees-content', 'nav-employees', 'Manage Employees'); loadManageEmployees(); },
            'nav-attendance': () => {
                activateSection('attendance-system-content', 'nav-attendance', 'Daily Attendance System');
                document.getElementById('attendance-date-picker').value = currentAttendanceDate;
                document.getElementById('current-attendance-date-display').textContent = formatDateForDisplay(new Date());
                loadAttendanceSystem(currentAttendanceDate);
            },
            'nav-history': () => {
                activateSection('attendance-history-content', 'nav-history', 'Attendance History');
                document.getElementById('history-date-filter').value = getTodayDateString();
                loadAttendanceHistory(getTodayDateString());
            },
            'nav-payroll': () => { activateSection('payroll-summary-content', 'nav-payroll', 'Payroll Summary'); loadPayrollSummary(); },
            'nav-advances': () => { activateSection('salary-advances-content', 'nav-advances', 'Salary Advances'); loadSalaryAdvanceSection(); },
            'nav-reports': () => activateSection('reports-analytics-content', 'nav-reports', 'Reports & Analytics'),
            'nav-settings': () => activateSection('settings-content', 'nav-settings', 'Settings')
        };
        navLinks.forEach(link => link.addEventListener('click', (e) => navActions[e.currentTarget.id]()));
        if (menuToggleBtn) menuToggleBtn.addEventListener('click', () => dashboardWrapper.classList.toggle('sidebar-open'));
        const enrollModal = document.getElementById('enroll-modal');
        const enrollForm = document.getElementById('enroll-form');
        const enrollBtn = document.getElementById('enrollBtn');
        const quickEnrollBtn = document.getElementById('quick-enroll-btn');
        const closeEnrollModalBtn = document.getElementById('close-enroll-modal');
        if (enrollBtn) enrollBtn.addEventListener('click', () => showModal(enrollModal));
        if (quickEnrollBtn) quickEnrollBtn.addEventListener('click', () => showModal(enrollModal));
        if (closeEnrollModalBtn) closeEnrollModalBtn.addEventListener('click', () => { hideModals(); enrollForm.reset(); });
        if (enrollForm) enrollForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            hideModals();
            try {
                let newUserId = 101;
                if (allEmployeeData.length > 0) {
                    const maxId = Math.max(...allEmployeeData.map(emp => parseInt(emp.userId) || 0));
                    newUserId = maxId >= 101 ? maxId + 1 : 101;
                }
                const newEmployee = {
                    userId: String(newUserId),
                    name: document.getElementById('name').value,
                    phone: document.getElementById('phone').value,
                    aadhar: document.getElementById('aadhar').value,
                    baseSalary: parseFloat(document.getElementById('salary').value),
                    joiningDate: firebase.firestore.Timestamp.fromDate(new Date(document.getElementById('joining-date').value))
                };
                await db.collection('employees').add(newEmployee);
                showMessage("Success", "New employee enrolled successfully!", true);
                enrollForm.reset();
                refreshDashboardData();
            } catch (error) {
                showMessage("Enrollment Failed", `Error: ${error.message}`, false);
            }
        });
        document.getElementById('quick-view-all-employees-btn')?.addEventListener('click', () => navActions['nav-employees']());
        document.getElementById('close-employee-details-modal')?.addEventListener('click', hideModals);
        document.getElementById('close-advance-details-modal')?.addEventListener('click', hideModals);
        document.getElementById('record-advance-form')?.addEventListener('submit', handleRecordAdvance);
        document.getElementById('setAttendanceDateBtn')?.addEventListener('click', handleSetAttendanceDate);
        document.getElementById('markAllPresentBtn')?.addEventListener('click', handleMarkAllPresent);
        document.getElementById('filterAttendanceBtn')?.addEventListener('click', () => loadAttendanceHistory(document.getElementById('history-date-filter').value));
        fetchData().then(() => loadDashboardOverview());
    };
    
    async function handleRecordAdvance(e) {
        e.preventDefault();
        const amount = parseFloat(document.getElementById('advance-amount').value);
        const date = new Date(document.getElementById('advance-date').value);
        if (!currentlyViewedEmployeeId || !amount || !date) return showMessage("Error", "Missing information.", false);
        try {
            const employee = allEmployeeData.find(emp => emp.userId === currentlyViewedEmployeeId);
            await db.collection('advances').add({
                userId: currentlyViewedEmployeeId,
                name: employee.name,
                date: firebase.firestore.Timestamp.fromDate(date),
                amount: amount
            });
            e.target.reset();
            await refreshDashboardData();
            showAdvanceDetailsModal(currentlyViewedEmployeeId);
        } catch (error) {
            showMessage("Operation Failed", `Error: ${error.message}`, false);
        }
    }
    function handleSetAttendanceDate() {
        const datePicker = document.getElementById('attendance-date-picker');
        if (!datePicker.value) return showMessage("Input Required", "Please select a date.", false);
        currentAttendanceDate = datePicker.value;
        document.getElementById('current-attendance-date-display').textContent = formatDateForDisplay(new Date(currentAttendanceDate));
        showMessage("Date Set", `Attendance will now be marked for ${formatDateForDisplay(new Date(currentAttendanceDate))}.`, true);
        loadAttendanceSystem(currentAttendanceDate);
    }
    async function handleMarkAllPresent() {
        const displayDate = formatDateForDisplay(new Date(currentAttendanceDate));
        if (!confirm(`Mark ALL employees PRESENT for ${displayDate}? This will overwrite existing records for this date.`)) return;
        try {
            const parts = currentAttendanceDate.split('-');
            const attendanceDate = new Date(parts[0], parts[1] - 1, parts[2]);

            const batch = db.batch();
            const querySnapshot = await db.collection('attendance')
                .where('date', '==', firebase.firestore.Timestamp.fromDate(attendanceDate)).get();
            querySnapshot.forEach(doc => batch.delete(doc.ref));
            allEmployeeData.forEach(emp => {
                const newRecordRef = db.collection('attendance').doc();
                batch.set(newRecordRef, {
                    userId: emp.userId, name: emp.name,
                    date: firebase.firestore.Timestamp.fromDate(attendanceDate), status: 'Present'
                });
            });
            await batch.commit();
            showMessage("Success", `All employees marked as Present.`, true);
            refreshDashboardData();
        } catch (error) {
            showMessage("Operation Failed", `Error: ${error.message}`, false);
        }
    }

    const loadDashboardOverview = () => {
        const totalEmployees = allEmployeeData.length;
        if (totalEmployees === 0) {
            ['total-employees-stat', 'today-present-stat', 'today-absent-stat'].forEach(id => document.getElementById(id).textContent = '0');
            document.getElementById('avg-salary-stat').textContent = '₹0.00';
            return;
        }
        let todayPresent = 0;
        let todayAbsent = 0;
        let totalBaseSalary = 0;
        const todayDateStr = getTodayDateString();
        
        allEmployeeData.forEach(emp => {
            totalBaseSalary += emp.baseSalary;
            const todayRecord = emp.attendanceHistory.find(r => formatDateForDisplay(r.Timestamp) === formatDateForDisplay(new Date(todayDateStr)));
            if (todayRecord) {
                if (todayRecord.Status === 'Present') todayPresent++;
                else if (todayRecord.Status === 'Absent') todayAbsent++;
            }
        });
        document.getElementById('total-employees-stat').textContent = totalEmployees;
        document.getElementById('today-present-stat').textContent = todayPresent;
        document.getElementById('today-absent-stat').textContent = todayAbsent;
        document.getElementById('avg-salary-stat').textContent = `₹${(totalBaseSalary / totalEmployees).toFixed(2)}`;
    };
    
    const loadManageEmployees = () => {
        const tableBody = document.getElementById('admin-table-body');
        tableBody.innerHTML = '';
        allEmployeeData.forEach(emp => {
            tableBody.innerHTML += `<tr>
                <td>${emp.userId}</td>
                <td><a href="#" class="view-details-link" data-employee-id="${emp.userId}">${emp.name}</a></td>
                <td>${emp.phone}</td>
                <td>${emp.aadhar}</td>
                <td>₹${emp.baseSalary.toFixed(2)}</td>
                <td>${emp.presentDays}</td>
                <td>${emp.absentDays}</td>
                <td>₹${emp.calculatedSalary.toFixed(2)}</td>
                <td class="actions-cell">
                    <button class="btn btn-primary btn-small view-details-btn" data-employee-id="${emp.userId}"><i class="fas fa-eye"></i> View</button>
                    <button class="btn btn-danger btn-small delete-employee-btn" data-employee-id="${emp.userId}" data-doc-id="${emp.docId}" data-employee-name="${emp.name}"><i class="fas fa-trash"></i> Delete</button>
                </td>
            </tr>`;
        });
        tableBody.querySelectorAll('.view-details-link, .view-details-btn').forEach(button => {
            button.addEventListener('click', (e) => showEmployeeDetails(e.currentTarget.dataset.employeeId));
        });
        tableBody.querySelectorAll('.delete-employee-btn').forEach(button => {
            button.addEventListener('click', (e) => {
                const { employeeId, docId, employeeName } = e.currentTarget.dataset;
                if (confirm(`Are you sure you want to delete ${employeeName}? This is permanent.`)) {
                    deleteEmployee(employeeId, docId);
                }
            });
        });
    };

    const showEmployeeDetails = (employeeId) => {
        const employee = allEmployeeData.find(emp => emp.userId === employeeId);
        if (!employee) return;
        
        document.getElementById('detail-id').textContent = employee.userId;
        document.getElementById('detail-name').textContent = employee.name;
        document.getElementById('detail-phone').textContent = employee.phone;
        document.getElementById('detail-base-salary').textContent = `₹${employee.baseSalary.toFixed(2)}`;
        document.getElementById('detail-present-days').textContent = employee.presentDays;
        document.getElementById('detail-absent-days').textContent = employee.absentDays;
        document.getElementById('detail-advances').textContent = `- ₹${employee.totalMonthlyAdvance.toFixed(2)}`;
        document.getElementById('detail-calculated-salary').textContent = `₹${employee.calculatedSalary.toFixed(2)}`;

        calendarDate = new Date();
        generateCalendar(calendarDate.getFullYear(), calendarDate.getMonth(), employee.attendanceHistory, 'admin');

        const prevBtn = document.getElementById('admin-cal-prev-month-btn');
        const nextBtn = document.getElementById('admin-cal-next-month-btn');

        prevBtn.replaceWith(prevBtn.cloneNode(true));
        nextBtn.replaceWith(nextBtn.cloneNode(true));

        document.getElementById('admin-cal-prev-month-btn').addEventListener('click', () => {
            calendarDate.setMonth(calendarDate.getMonth() - 1);
            generateCalendar(calendarDate.getFullYear(), calendarDate.getMonth(), employee.attendanceHistory, 'admin');
        });
        document.getElementById('admin-cal-next-month-btn').addEventListener('click', () => {
            calendarDate.setMonth(calendarDate.getMonth() + 1);
            generateCalendar(calendarDate.getFullYear(), calendarDate.getMonth(), employee.attendanceHistory, 'admin');
        });
        
        showModal(document.getElementById('employee-details-modal'));
    };

    const deleteEmployee = async (userId, docId) => {
        try {
            const batch = db.batch();
            batch.delete(db.collection('employees').doc(docId));
            const attendanceQuery = await db.collection('attendance').where('userId', '==', userId).get();
            attendanceQuery.forEach(doc => batch.delete(doc.ref));
            const advancesQuery = await db.collection('advances').where('userId', '==', userId).get();
            advancesQuery.forEach(doc => batch.delete(doc.ref));
            await batch.commit();
            showMessage("Success", "Employee and all their data removed.", true);
            refreshDashboardData();
        } catch (error) {
            showMessage("Deletion Failed", `Error: ${error.message}`, false);
        }
    };
    
    const markEmployeeAttendance = async (userId, name, status) => {
        try {
            const parts = currentAttendanceDate.split('-');
            const year = parseInt(parts[0], 10);
            const month = parseInt(parts[1], 10) - 1;
            const day = parseInt(parts[2], 10);
            
            const attendanceDate = new Date(year, month, day);
            const startOfDay = new Date(year, month, day, 0, 0, 0, 0);
            const endOfDay = new Date(year, month, day, 23, 59, 59, 999);
            
            const querySnapshot = await db.collection('attendance').where('userId', '==', userId).where('date', '>=', startOfDay).where('date', '<=', endOfDay).get();

            if (!querySnapshot.empty) {
                await db.collection('attendance').doc(querySnapshot.docs[0].id).update({ status: status });
            } else {
                await db.collection('attendance').add({
                    userId: userId, name: name, status: status,
                    date: firebase.firestore.Timestamp.fromDate(attendanceDate),
                });
            }
            refreshDashboardData();
        } catch (error) {
            showMessage("Error", `Failed to mark attendance: ${error.message}`, false);
        }
    };

    const loadAttendanceSystem = (dateStr) => {
        const tableBody = document.getElementById('attendance-table-body');
        tableBody.innerHTML = '';
        const formattedDateStr = formatDateForDisplay(new Date(dateStr));
        allEmployeeData.forEach(emp => {
            const record = emp.attendanceHistory.find(r => formatDateForDisplay(r.Timestamp) === formattedDateStr);
            const status = record ? record.Status : 'Not Marked';
            tableBody.innerHTML += `<tr>
                <td>${emp.userId}</td><td>${emp.name}</td>
                <td><span class="status-badge status-${status.toLowerCase().replace(' ', '-')}">${status}</span></td>
                <td><div class="attendance-actions">
                    <button class="btn btn-mark-present" data-employee-id="${emp.userId}" data-employee-name="${emp.name}" ${status === 'Present' ? 'disabled' : ''}>Present</button>
                    <button class="btn btn-mark-absent" data-employee-id="${emp.userId}" data-employee-name="${emp.name}" ${status === 'Absent' ? 'disabled' : ''}>Absent</button>
                </div></td>
            </tr>`;
        });
        tableBody.querySelectorAll('.btn-mark-present').forEach(b => b.addEventListener('click', e => markEmployeeAttendance(e.target.dataset.employeeId, e.target.dataset.employeeName, 'Present')));
        tableBody.querySelectorAll('.btn-mark-absent').forEach(b => b.addEventListener('click', e => markEmployeeAttendance(e.target.dataset.employeeId, e.target.dataset.employeeName, 'Absent')));
    };
    
    const loadAttendanceHistory = (dateFilter) => {
        const tableBody = document.getElementById('attendance-history-table-body');
        tableBody.innerHTML = '';
        let recordsFound = false;
        const formattedDateFilter = formatDateForDisplay(new Date(dateFilter));
        allEmployeeData.forEach(emp => {
            const entry = emp.attendanceHistory.find(r => formatDateForDisplay(r.Timestamp) === formattedDateFilter);
            const status = entry ? entry.Status : 'Not Marked';
            if (entry) recordsFound = true;
            tableBody.innerHTML += `<tr>
                <td>${formattedDateFilter}</td><td>${emp.userId}</td><td>${emp.name}</td>
                <td><span class="status-badge status-${status.toLowerCase().replace(' ', '-')}">${status}</span></td>
            </tr>`;
        });
        if (!recordsFound) tableBody.innerHTML = `<tr><td colspan="4">No attendance records found for ${formattedDateFilter}.</td></tr>`;
    };
    
    const loadPayrollSummary = () => {
        const payrollTableBody = document.getElementById('payroll-table-body');
        payrollTableBody.innerHTML = '';
        allEmployeeData.forEach(emp => {
            payrollTableBody.innerHTML += `<tr>
                <td>${emp.userId}</td><td>${emp.name}</td><td>₹${emp.baseSalary.toFixed(2)}</td>
                <td>${emp.presentDays}</td><td>₹${emp.totalMonthlyAdvance.toFixed(2)}</td>
                <td><strong>₹${emp.calculatedSalary.toFixed(2)}</strong></td>
            </tr>`;
        });
    };
    
    const loadSalaryAdvanceSection = () => {
        const employeeList = document.getElementById('employee-advance-list');
        employeeList.innerHTML = '';
        if (allEmployeeData.length > 0) {
            allEmployeeData.forEach(emp => {
                const li = document.createElement('li');
                li.dataset.employeeId = emp.userId;
                li.innerHTML = `<span class="employee-name">${emp.name}</span><span class="employee-id">ID: ${emp.userId}</span>`;
                li.addEventListener('click', () => showAdvanceDetailsModal(emp.userId));
                employeeList.appendChild(li);
            });
        } else {
            employeeList.innerHTML = '<li>No employees found.</li>';
        }
    };
    
    const showAdvanceDetailsModal = (employeeId) => {
        currentlyViewedEmployeeId = employeeId;
        const employee = allEmployeeData.find(emp => emp.userId === employeeId);
        if (!employee) return;
        
        const salaryBeforeAdvance = employee.calculatedSalary + employee.totalMonthlyAdvance;

        document.getElementById('adv-modal-name').textContent = employee.name;
        document.getElementById('adv-base-salary').textContent = `₹${employee.baseSalary.toFixed(2)}`;
        document.getElementById('adv-calculated-salary').textContent = `₹${salaryBeforeAdvance.toFixed(2)}`;
        document.getElementById('adv-total-advances').textContent = `- ₹${employee.totalMonthlyAdvance.toFixed(2)}`;
        document.getElementById('adv-payable-salary').textContent = `₹${employee.calculatedSalary.toFixed(2)}`;
        document.getElementById('advance-date').value = getTodayDateString();
        
        const historyBody = document.getElementById('adv-history-body');
        historyBody.innerHTML = '';
        
        const advances = employee.transactionHistory.filter(t => t.type === 'advance');
        
        if (advances && advances.length > 0) {
            advances.forEach(adv => {
                historyBody.innerHTML += `<tr>
                    <td>${formatDateForDisplay(adv.date)}</td>
                    <td>₹${adv.amount}</td>
                </tr>`;
            });
        } else {
            historyBody.innerHTML = '<tr><td colspan="2">No advance history for this employee.</td></tr>';
        }
        
        showModal(document.getElementById('advance-details-modal'));
    };

    // --- INITIALIZATION ---
    if (document.querySelector('.admin-login-body')) {
        handleAdminLogin();
    } else if (document.querySelector('.dashboard-body')) {
        initializeAdminDashboard();
    } else {
        document.getElementById('adminLoginBtn')?.addEventListener('click', () => goToPage('admin_login'));
        handleEmployeeLogin();
    }
});