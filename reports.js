document.addEventListener('DOMContentLoaded', () => {
    if (!document.body.classList.contains('dashboard-body')) return;

    // --- DOM ELEMENTS ---
    const yearSelector = document.getElementById('report-year-selector');
    const monthSelector = document.getElementById('report-month-selector');
    const reportContainer = document.getElementById('report-list-container');
    const salaryStatusModal = document.getElementById('salary-status-modal');
    const closeStatusModalBtn = document.getElementById('close-status-modal');
    
    // --- GLOBAL STATE ---
    let fullYearData = {};

    // --- DATA FETCHING & PROCESSING (OPTIMIZED) ---
    const fetchReportData = async (year) => {
        if (!year) return;
        reportContainer.innerHTML = '<p>Loading report data, please wait...</p>';

        try {
            const employeeSnapshot = await db.collection('employees').get();
            const allEmployees = employeeSnapshot.docs.map(doc => ({ userId: doc.data().userId, name: doc.data().name, baseSalary: doc.data().baseSalary }));

            const yearStartDate = new Date(year, 0, 1);
            const yearEndDate = new Date(year, 11, 31, 23, 59, 59);

            const attendanceSnapshot = await db.collection('attendance').where('date', '>=', yearStartDate).where('date', '<=', yearEndDate).get();
            const advancesSnapshot = await db.collection('advances').where('date', '>=', yearStartDate).where('date', '<=', yearEndDate).get();
            const historySnapshot = await db.collection('payrollHistory').where('year', '==', parseInt(year)).get();

            const attendanceByUserId = {};
            attendanceSnapshot.docs.forEach(doc => {
                const data = doc.data();
                if (!attendanceByUserId[data.userId]) attendanceByUserId[data.userId] = [];
                attendanceByUserId[data.userId].push(data);
            });

            const advancesByUserId = {};
            advancesSnapshot.docs.forEach(doc => {
                const data = doc.data();
                if (!advancesByUserId[data.userId]) advancesByUserId[data.userId] = [];
                advancesByUserId[data.userId].push(data);
            });

            const historyByPayrollId = {};
            historySnapshot.docs.forEach(doc => {
                const data = doc.data();
                historyByPayrollId[data.payrollId] = data;
            });
            
            fullYearData = {}; 

            for (const emp of allEmployees) {
                let runningBalance = 0;
                fullYearData[emp.userId] = [];
                const empAttendance = attendanceByUserId[emp.userId] || [];
                const empAdvances = advancesByUserId[emp.userId] || [];

                for (let month = 0; month < 12; month++) {
                    const presentDays = empAttendance.filter(att => att.date.toDate().getMonth() === month && att.status === 'Present').length;
                    const totalAdvances = empAdvances.filter(adv => adv.date.toDate().getMonth() === month).reduce((sum, adv) => sum + adv.amount, 0);
                    
                    const earnedSalary = Math.round((emp.baseSalary / 30) * presentDays);
                    const previousBalance = runningBalance;
                    
                    const payrollId = `${emp.userId}_${year}_${month}`;
                    const historyRecord = historyByPayrollId[payrollId];
                    const payments = historyRecord ? historyRecord.payments || [] : [];
                    const totalPaid = payments.reduce((sum, p) => sum + p.amountPaid, 0);

                    const amountDue = Math.round(earnedSalary - totalAdvances + previousBalance - totalPaid);

                    fullYearData[emp.userId].push({
                        month, year, userId: emp.userId, name: emp.name,
                        earnedSalary, totalAdvances, totalPaid,
                        previousBalance, amountDue,
                        payments, payrollId
                    });
                    
                    runningBalance = amountDue < 0 ? 0 : amountDue;
                }
            }
            renderReport(monthSelector.value);
        } catch (error) {
            console.error("Error fetching report data: ", error);
            reportContainer.innerHTML = `<p style="color: red;">Error: ${error.message}</p>`;
        }
    };

    // --- UI RENDERING ---
    const renderReport = (month) => {
        let listHTML = '<ul class="report-employee-list">';
        let hasData = false;

        for (const userId in fullYearData) {
            const empMonthData = fullYearData[userId][month];
            
            if (empMonthData && (empMonthData.earnedSalary > 0 || empMonthData.previousBalance > 0)) {
                hasData = true;
                
                let status = 'Unpaid';
                let statusClass = 'status-unpaid';
                
                if (empMonthData.amountDue <= 0) {
                    status = 'Paid';
                    statusClass = 'status-paid';
                } else if (empMonthData.totalPaid > 0) {
                    status = 'Partially Paid';
                    statusClass = 'status-partially-paid';
                }

                listHTML += `
                    <li class="report-employee-item" data-userid="${userId}">
                        <div class="emp-info">
                            <i class="fas fa-user-circle"></i>
                            <div>
                                <span class="emp-name">${empMonthData.name}</span>
                                <span class="emp-id">ID: ${empMonthData.userId}</span>
                            </div>
                        </div>
                        <div class="emp-details">
                            <strong class="emp-salary">₹${empMonthData.amountDue}</strong>
                            <span class="status-badge ${statusClass}">${status}</span>
                        </div>
                    </li>`;
            }
        }
        if (!hasData) listHTML += '<li class="report-employee-item-empty">No payroll data for this period.</li>';
        listHTML += '</ul>';
        reportContainer.innerHTML = listHTML;
    };

    const showSalaryStatusModal = (userId, year, month) => {
        const data = fullYearData[userId][month];
        if (!data) return;

        document.getElementById('status-modal-emp-name').textContent = data.name;
        document.getElementById('status-modal-current-salary').textContent = `₹${data.earnedSalary}`;
        document.getElementById('status-modal-prev-balance').textContent = `₹${data.previousBalance}`;
        document.getElementById('status-modal-advances').textContent = `- ₹${data.totalAdvances}`;
        document.getElementById('status-modal-paid').textContent = `- ₹${data.totalPaid}`;
        document.getElementById('status-modal-total-due').textContent = `₹${data.amountDue}`;

        const paymentForm = document.getElementById('make-payment-form');
        const paymentAmountInput = document.getElementById('payment-amount');
        
        if (data.amountDue < 1) {
            paymentForm.style.display = 'none';
        } else {
            paymentForm.style.display = 'flex';
            paymentAmountInput.value = data.amountDue;
            paymentAmountInput.max = data.amountDue;
        }
        
        const formSubmitHandler = (event) => {
            event.preventDefault();
            handleMakePayment(data, event.currentTarget);
        };
        
        paymentForm.removeEventListener('submit', paymentForm.submitHandler);
        paymentForm.addEventListener('submit', formSubmitHandler);
        paymentForm.submitHandler = formSubmitHandler;

        const paymentHistoryList = document.getElementById('payment-history-list');
        paymentHistoryList.innerHTML = '';
        if (data.payments && data.payments.length > 0) {
            data.payments.forEach(p => {
                paymentHistoryList.innerHTML += `<li>
                    <span class="date">Paid on: ${p.datePaid.toDate().toLocaleDateString()}</span>
                    <strong class="amount">₹${p.amountPaid}</strong>
                </li>`;
            });
        } else {
            paymentHistoryList.innerHTML = '<li>No payments made this month.</li>';
        }
        
        window.showModal(salaryStatusModal);
    };

    const handleMakePayment = async (data, formElement) => {
        const button = formElement.querySelector('button');
        const amountInput = formElement.querySelector('#payment-amount');
        
        const amountToPay = parseInt(amountInput.value, 10);

        if (isNaN(amountToPay) || amountToPay <= 0) {
            return window.showMessage("Invalid Amount", "Please enter a valid amount > 0.", false);
        }
        if (amountToPay > data.amountDue) {
            return window.showMessage("Invalid Amount", "Cannot pay more than the total due amount.", false);
        }

        button.disabled = true;
        button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';

        const newPayment = {
            amountPaid: amountToPay,
            datePaid: firebase.firestore.Timestamp.now()
        };

        try {
            await db.collection('payrollHistory').doc(data.payrollId).set({
                payrollId: data.payrollId,
                userId: data.userId,
                name: data.name,
                year: parseInt(data.year),
                month: parseInt(data.month),
                payments: firebase.firestore.FieldValue.arrayUnion(newPayment)
            }, { merge: true });

            const currentData = fullYearData[data.userId][data.month];
            currentData.payments.push(newPayment);
            currentData.totalPaid += newPayment.amountPaid;
            currentData.amountDue -= newPayment.amountPaid;

            window.hideModals();
            renderReport(monthSelector.value);
            window.showMessage("Success", `Payment of ₹${amountToPay} recorded.`, true);

        } catch (error) {
            window.showMessage("Error", `Failed to record payment: ${error.message}`, false);
            button.disabled = false;
            button.innerHTML = '<i class="fas fa-check"></i> Confirm Payment';
        }
    };
    
    const initReports = () => {
        const currentYear = new Date().getFullYear();
        for (let i = currentYear; i >= currentYear - 5; i--) {
            yearSelector.innerHTML += `<option value="${i}">${i}</option>`;
        }
        monthSelector.value = new Date().getMonth();

        yearSelector.addEventListener('change', () => fetchReportData(yearSelector.value));
        monthSelector.addEventListener('change', () => renderReport(monthSelector.value));
        
        closeStatusModalBtn.addEventListener('click', window.hideModals);

        reportContainer.addEventListener('click', (event) => {
            const employeeItem = event.target.closest('.report-employee-item');
            if (employeeItem) {
                const userId = employeeItem.dataset.userid;
                showSalaryStatusModal(userId, yearSelector.value, monthSelector.value);
            }
        });
        
        fetchReportData(currentYear);
    };

    document.getElementById('nav-reports')?.addEventListener('click', () => {
        if (!yearSelector.dataset.initialized) {
            initReports();
            yearSelector.dataset.initialized = 'true';
        }
    });
});