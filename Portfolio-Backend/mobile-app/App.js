import { registerOfflineShell } from './src/services/registerOfflineShell';
import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  SafeAreaView,
  View,
  StatusBar,
  Platform,
  Alert,
  Text,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDatabase } from './src/db/database';
import { reconcileAlarms } from './src/services/alarmReconciliationEngine';
import Header from './src/components/Header';
import SyncStatusBar from './src/components/common/SyncStatusBar';
import SidebarDrawer from './src/components/SidebarDrawer';
import AuthScreen from './src/screens/auth/AuthScreen';
import DashboardScreen from './src/screens/DashboardScreen';
import {
  BlogsScreen,
  BlogFormScreen,
  ProjectsScreen,
  ProjectFormScreen,
  SkillsScreen,
  GalleryScreen,
  ContactsScreen,
  EducationScreen,
  SocialLinksScreen,
} from './src/screens/portfolio';
import ProfileScreen from './src/screens/ProfileScreen';
import CalendarScreen from './src/screens/calendar/CalendarScreen';
import NotesScreen from './src/screens/notes/NotesScreen';
import WorkoutDietScreen from './src/screens/workout/WorkoutDietScreen';
import FinanceScreen from './src/screens/finance/FinanceScreen';
import InvestmentScreen from './src/screens/finance/InvestmentScreen';
import InvestmentAnalyticsScreen from './src/screens/finance/InvestmentAnalyticsScreen';
import PortfolioInsightsScreen from './src/screens/finance/PortfolioInsightsScreen';
import AiStockAnalyzerScreen from './src/screens/finance/AiStockAnalyzerScreen';
import ApiManagementScreen from './src/screens/api/ApiManagementScreen';
import ProjectApiScreen from './src/screens/api/ProjectApiScreen';
import AiColdEmailScreen from './src/screens/ai/AiColdEmailScreen';
import StudyHubScreen from './src/screens/study/StudyHubScreen';
import StudyWorkspaceScreen from './src/screens/study/StudyWorkspaceScreen';
import TcsNqtQuizScreen from './src/screens/quizzes/TcsNqtQuizScreen';
import VaultScreen from './src/screens/vault/VaultScreen';

// Calculate safe status bar height for Android to prevent header colliding with notification bar
const ANDROID_STATUS_BAR_HEIGHT = Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 36) : 0;


// React Native Web Polyfill: Enable native web confirm/alert dialogs and execute button callbacks
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  if (typeof document !== 'undefined') {
    const styleEl = document.createElement('style');
    styleEl.textContent = `
      *, *::before, *::after {
        box-sizing: border-box !important;
      }
      html, body {
        max-width: 100vw !important;
        width: 100% !important;
        overflow-x: hidden !important;
      }
      #root {
        max-width: 100vw !important;
        width: 100% !important;
        overflow-x: hidden !important;
      }
    `;
    document.head.appendChild(styleEl);
  }

  Alert.alert = (title, message, buttons) => {
    const formattedMsg = title ? (message ? `${title}\n\n${message}` : title) : (message || '');
    if (!buttons || buttons.length <= 1) {
      window.alert(formattedMsg);
      if (buttons && buttons[0]?.onPress) {
        buttons[0].onPress();
      }
      return;
    }
    const cancelBtn = buttons.find((b) => b.style === 'cancel');
    const confirmBtn = buttons.find((b) => b.style !== 'cancel') || buttons[buttons.length - 1];
    const ok = window.confirm(formattedMsg);
    if (ok) {
      if (confirmBtn?.onPress) confirmBtn.onPress();
    } else {
      if (cancelBtn?.onPress) cancelBtn.onPress();
    }
  };
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary Caught]', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <View style={{ flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8fafc' }}>
          <View style={{ backgroundColor: '#ffffff', borderRadius: 16, padding: 24, maxWidth: 500, width: '100%', alignItems: 'center', borderWidth: 1, borderColor: '#fee2e2' }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#fee2e2', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
              <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#ef4444' }} />
            </View>
            <View style={{ marginBottom: 8 }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: '#0f172a', textAlign: 'center' }}>Display Error</Text>
            </View>
            <Text style={{ fontSize: 13, color: '#64748b', textAlign: 'center', marginBottom: 16 }}>
              {this.state.error?.message || 'An error occurred while rendering this screen.'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                onPress={() => this.setState({ hasError: false, error: null })}
                style={{ backgroundColor: '#3b82f6', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8 }}
              >
                <Text style={{ color: '#ffffff', fontWeight: '600', fontSize: 14 }}>Try Again</Text>
              </TouchableOpacity>
              {this.props.onReset && (
                <TouchableOpacity
                  onPress={() => {
                    this.setState({ hasError: false, error: null });
                    this.props.onReset();
                  }}
                  style={{ backgroundColor: '#f1f5f9', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8 }}
                >
                  <Text style={{ color: '#334155', fontWeight: '600', fontSize: 14 }}>Go to Dashboard</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  // Authentication State
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);

  // Navigation State: default starting route is Dashboard
  const [currentRoute, setCurrentRoute] = useState('Dashboard');
  const [routeParams, setRouteParams] = useState({});
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activeStudyField, setActiveStudyField] = useState(null);

  // Restore authenticated session from AsyncStorage on app open
  useEffect(() => {
    registerOfflineShell();
    const restoreSession = async () => {
      try {
        // Initialize SQLite DB and reconcile local alarms on startup
        getDatabase()
          .then(() => reconcileAlarms().catch(() => {}))
          .catch((e) => console.warn('[DB Init]', e.message));

        const storedUser = await AsyncStorage.getItem('AUTH_USER');
        if (storedUser) {
          const user = JSON.parse(storedUser);
          if (user && (user.email || user._id || user.id)) {
            setCurrentUser(user);
            setIsAuthenticated(true);
          }
        }
      } catch (err) {
        console.warn('[Auth] Failed to restore session from AsyncStorage:', err.message);
      } finally {
        setIsAuthChecking(false);
      }
    };
    restoreSession();
  }, []);

  const handleLoginSuccess = async (user) => {
    try {
      await AsyncStorage.setItem('AUTH_USER', JSON.stringify(user || { email: 'admin' }));
    } catch (e) {
      console.warn('[Auth] Failed to persist user session:', e.message);
    }
    setCurrentUser(user);
    setIsAuthenticated(true);
    setCurrentRoute('Dashboard');
  };

  const handleLogout = async () => {
    try {
      await AsyncStorage.removeItem('AUTH_USER');
    } catch (e) {
      console.warn('[Auth] Failed to remove user session:', e.message);
    }
    setIsAuthenticated(false);
    setCurrentUser(null);
    setIsDrawerOpen(false);
  };

  const navigate = (route, params = {}) => {
    setCurrentRoute(route);
    setRouteParams(params);
    if (route !== 'Study') {
      setActiveStudyField(null);
    }
  };

  // While restoring session from storage on app launch, show minimal splash spinner
  if (isAuthChecking) {
    return (
      <SafeAreaView style={[styles.safeArea, { justifyContent: 'center', alignItems: 'center' }]}>
        <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
        <ActivityIndicator size="large" color="#7e37d8" />
        <Text style={{ marginTop: 14, fontSize: 13, color: '#64748b', fontWeight: '600' }}>
          Loading your session...
        </Text>
      </SafeAreaView>
    );
  }

  // If not logged in, show Auth / Sign In screen first (matching website LoginLayout)
  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor="#f8fafc" />
        <AuthScreen onLoginSuccess={handleLoginSuccess} />
      </SafeAreaView>
    );
  }

  const renderCurrentScreen = () => {
    switch (currentRoute) {
      case 'Dashboard':
        return <DashboardScreen onNavigate={navigate} />;

      case 'Calendar':
        return <CalendarScreen onNavigate={navigate} />;

      case 'Notes':
        return <NotesScreen onNavigate={navigate} routeParams={routeParams} />;

      case 'WorkoutDiet':
        return <WorkoutDietScreen onNavigate={navigate} routeParams={routeParams} />;

      case 'Finance':
        return <FinanceScreen onNavigate={navigate} />;

      case 'Investments':
        return <InvestmentScreen onNavigate={navigate} />;

      case 'InvestmentAnalytics':
        return <InvestmentAnalyticsScreen onNavigate={navigate} />;

      case 'PortfolioInsights':
        return <PortfolioInsightsScreen onNavigate={navigate} />;

      case 'AiStockAnalyzer':
        return <AiStockAnalyzerScreen onNavigate={navigate} />;


      case 'Blogs':
        return (
          <BlogsScreen
            onNavigate={navigate}
            initialFilter={routeParams?.filter || 'publish'}
          />
        );

      case 'BlogForm':
        return (
          <BlogFormScreen
            blog={routeParams?.blog}
            onBack={() => navigate('Blogs')}
            onSuccess={() => navigate('Blogs')}
          />
        );

      case 'Projects':
        return (
          <ProjectsScreen
            onNavigate={navigate}
            initialFilter={routeParams?.filter || 'publish'}
          />
        );

      case 'ProjectForm':
        return (
          <ProjectFormScreen
            project={routeParams?.project}
            onBack={() => navigate('Projects')}
            onSuccess={() => navigate('Projects')}
          />
        );

      case 'Skills':
        return <SkillsScreen onNavigate={navigate} routeParams={routeParams} />;

      case 'Gallery':
        return <GalleryScreen onNavigate={navigate} routeParams={routeParams} />;

      case 'Contacts':
        return <ContactsScreen onNavigate={navigate} />;

      case 'Education':
        return <EducationScreen onNavigate={navigate} />;

      case 'SocialLinks':
        return <SocialLinksScreen onNavigate={navigate} />;

      case 'ApiManagement':
        return <ApiManagementScreen onNavigate={navigate} />;

      case 'ProjectApi':
        return <ProjectApiScreen onNavigate={navigate} />;

      case 'AiColdEmail':
        return <AiColdEmailScreen onNavigate={navigate} />;

      case 'Profile':
        return <ProfileScreen onBack={() => navigate('Dashboard')} />;

      case 'Vault':
        return <VaultScreen onExitToDashboard={() => navigate('Dashboard')} />;

      default:
        return <DashboardScreen onNavigate={navigate} />;
    }
  };

  // Dedicated Isolated CipherVault Workspace:
  if (currentRoute === 'Vault') {
    return (
      <View style={{ flex: 1, backgroundColor: '#0b0f19', width: '100%', maxWidth: '100%', overflow: 'hidden' }}>
        <StatusBar barStyle="light-content" backgroundColor="#0b0f19" />
        <VaultScreen onExitToDashboard={() => navigate('Dashboard')} />
      </View>
    );
  }

  // Dedicated Isolated Study Flow Workspace & Folders Hub:
  // When active, main SidebarDrawer, Header, and SyncStatusBar are completely bypassed
  // Dedicated 'Exit to Dashboard' button allows returning to main dashboard
  if (currentRoute === 'Study') {
    if (!activeStudyField) {
      return (
        <View style={{ flex: 1, backgroundColor: '#0b0f19', width: '100%', maxWidth: '100%', overflow: 'hidden' }}>
          <StatusBar barStyle="light-content" backgroundColor="#0b0f19" />
          <StudyHubScreen
            onSelectField={(field) => setActiveStudyField(field)}
            onExitToDashboard={() => navigate('Dashboard')}
          />
        </View>
      );
    }

    return (
      <View style={{ flex: 1, backgroundColor: '#0b0f19', width: '100%', maxWidth: '100%', overflow: 'hidden' }}>
        <StatusBar barStyle="light-content" backgroundColor="#0b0f19" />
        <StudyWorkspaceScreen
          activeField={activeStudyField}
          onExit={() => setActiveStudyField(null)}
          routeParams={routeParams}
        />
      </View>
    );
  }

  // Dedicated TCS NQT workspace with its own quiz state and persistent data model.
  if (currentRoute === 'Quizzes') {
    const userId = String(currentUser?._id || currentUser?.id || currentUser?.email || 'admin');
    return (
      <View style={{ flex: 1, backgroundColor: '#07111f', width: '100%', maxWidth: '100%', overflow: 'hidden' }}>
        <StatusBar barStyle="light-content" backgroundColor="#07111f" />
        <TcsNqtQuizScreen userId={userId} onExitToDashboard={() => navigate('Dashboard')} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
      <View style={styles.appContainer}>
        {/* Top Header matching website Header component */}
        <Header
          onToggleMenu={() => setIsDrawerOpen(true)}
          onNavigate={navigate}
          onLogout={handleLogout}
        />

        {/* Global Offline / Syncing Status Indicator */}
        <SyncStatusBar />

        {/* Current Active Screen View */}
        <View style={styles.screenWrapper}>
          <ErrorBoundary key={currentRoute} onReset={() => navigate('Dashboard')}>
            {renderCurrentScreen()}
          </ErrorBoundary>
        </View>

        {/* Sidebar Navigation Drawer matching website Aside component */}
        <SidebarDrawer
          visible={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          currentRoute={currentRoute}
          onNavigate={navigate}
          onLogout={handleLogout}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#ffffff',
    paddingTop: ANDROID_STATUS_BAR_HEIGHT,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  appContainer: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    backgroundColor: 'rgb(248, 250, 252)',
    overflow: 'hidden',
  },
  screenWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
});
