import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  useWindowDimensions,
  Modal,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StudyDao } from '../../db/dao/StudyDao';

import StudySidebarDrawer from '../../components/study/StudySidebarDrawer';
import AddContentModal from '../../components/study/AddContentModal';
import StudyQuickQuizModal from '../../components/study/StudyQuickQuizModal';
import StudyPromptConfigModal from '../../components/study/StudyPromptConfigModal';

const SAFE_TOP_INSET =
  Platform.OS === 'android'
    ? Math.max(StatusBar.currentHeight || 0, 36) + 8
    : Platform.OS === 'ios'
    ? 44
    : 14;

import StudyDashboardScreen from './StudyDashboardScreen';
import StudyChunkReaderScreen from './StudyChunkReaderScreen';
import DailyQuizHubScreen from './DailyQuizHubScreen';
import DailyQuizRunnerScreen from './DailyQuizRunnerScreen';
import DailyQuizResultScreen from './DailyQuizResultScreen';
import WeakTopicsScreen from './WeakTopicsScreen';
import RevisionReportScreen from './RevisionReportScreen';
import DailyQuizSettingsScreen from './DailyQuizSettingsScreen';
import StudySearchScreen from './StudySearchScreen';
import ManageChaptersScreen from './ManageChaptersScreen';

export default function StudyWorkspaceScreen({
  onExit,
  activeField = null,
  routeParams = null,
}) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const isSmall = width < 500;
  const isNarrow = width < 380;

  const currentFieldId = activeField?.clientId || activeField?.id || 'field_ssc';
  const currentFieldName = activeField?.name || 'Study Flow';
  const currentFieldColor = activeField?.color || '#6366f1';
  const currentFieldIcon = activeField?.icon || 'book';

  // Study workspace internal route state
  const [activeView, setActiveView] = useState('dashboard');
  const [viewParams, setViewParams] = useState({});

  // Data cache
  const [subjects, setSubjects] = useState([]);
  const [chunks, setChunks] = useState([]);

  // UI state
  const [mobileDrawerVisible, setMobileDrawerVisible] = useState(false);
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [addTarget, setAddTarget] = useState(null);
  const [quickQuizModalVisible, setQuickQuizModalVisible] = useState(false);
  const [quickQuizSubjectId, setQuickQuizSubjectId] = useState(null);
  const [promptModalVisible, setPromptModalVisible] = useState(false);

  const refreshData = useCallback(async () => {
    try {
      const [subs, chs] = await Promise.all([
        StudyDao.getSubjects('admin', currentFieldId),
        StudyDao.getChunks(null, 'admin', currentFieldId),
      ]);
      const subjectIds = new Map((subs || []).flatMap((subject) =>
        [subject.id, subject.clientId, subject.serverId].filter(Boolean).map((id) => [id, subject.id])));
      const chunkIds = new Map((chs || []).flatMap((chunk) =>
        [chunk.id, chunk.clientId, chunk.serverId].filter(Boolean).map((id) => [id, chunk.id])));
      setSubjects(subs || []);
      setChunks((chs || []).map((chunk) => ({ ...chunk,
        subjectId: subjectIds.get(chunk.subjectId) || chunk.subjectId,
        parentChunkId: chunkIds.get(chunk.parentChunkId) || chunk.parentChunkId,
      })));
    } catch (err) {
      console.warn('[StudyWorkspace] refreshData error:', err);
    }
  }, [currentFieldId]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Handle chunk selection
  const handleSelectChunk = (chunkId) => {
    setViewParams({ chunkId });
    setActiveView('chunk');
    setMobileDrawerVisible(false);
  };

  // Handle general internal view navigation
  const handleNavigateView = (viewName, params = {}) => {
    setActiveView(viewName);
    setViewParams(params);
    setMobileDrawerVisible(false);
  };

  const handleOpenAddContent = (target = null) => {
    setAddTarget(target);
    setAddModalVisible(true);
    setMobileDrawerVisible(false);
  };

  const handleOpenQuickQuiz = (subjectId = null) => {
    setQuickQuizSubjectId(subjectId || subjects[0]?.id || null);
    setQuickQuizModalVisible(true);
    setMobileDrawerVisible(false);
  };

  const handleQuizReady = (subjectId, quizId) => {
    setActiveView('quiz_runner');
    setViewParams({ subjectId, quizId, timer: 10 });
    refreshData();
  };

  const handleAddSubject = async (name) => {
    try {
      await StudyDao.createSubject(name, '', 'admin', false, currentFieldId);
      await refreshData();
    } catch (e) {
      console.warn('[StudyWorkspace] Add subject error:', e);
      throw e;
    }
  };

  const handleDeleteSubject = async (subjectId) => {
    try {
      await StudyDao.deleteSubject(subjectId);
      await refreshData();
      if (activeView === 'chunk') {
        setActiveView('dashboard');
      }
    } catch (e) {
      console.warn('[StudyWorkspace] Delete subject error:', e);
    }
  };

  const handleDeleteChunk = async () => {
    await refreshData();
    setActiveView('dashboard');
  };

  // Active view renderer
  const renderCurrentView = () => {
    switch (activeView) {
      case 'dashboard':
        return (
          <StudyDashboardScreen
            subjects={subjects}
            chunks={chunks}
            fieldName={currentFieldName}
            fieldColor={currentFieldColor}
            onOpenAddContent={handleOpenAddContent}
            onOpenQuickQuiz={handleOpenQuickQuiz}
            onSelectChunk={handleSelectChunk}
            onOpenPromptConfig={() => setPromptModalVisible(true)}
          />
        );

      case 'chunk':
        return (
          <StudyChunkReaderScreen
            chunkId={viewParams.chunkId}
            subjects={subjects}
            chunks={chunks}
            onSelectChunk={handleSelectChunk}
            onNavigateHome={() => handleNavigateView('dashboard')}
            onOpenAddContent={handleOpenAddContent}
            onOpenQuickQuiz={handleOpenQuickQuiz}
            onChunkUpdated={refreshData}
            onChunkDeleted={handleDeleteChunk}
          />
        );

      case 'quiz_hub':
        return (
          <DailyQuizHubScreen
            subjects={subjects}
            onStartQuiz={(sId, qId) =>
              handleNavigateView('quiz_runner', { subjectId: sId, quizId: qId, timer: 10 })
            }
            onViewResult={(attemptId) =>
              handleNavigateView('quiz_result', { attemptId })
            }
            onNavigateWeakTopics={() => handleNavigateView('weak_topics')}
            onNavigateRevisionReport={() => handleNavigateView('revision')}
            onOpenQuickQuiz={handleOpenQuickQuiz}
          />
        );

      case 'quiz_runner':
        return (
          <DailyQuizRunnerScreen
            subjectId={viewParams.subjectId}
            quizId={viewParams.quizId}
            timerMin={viewParams.timer || 10}
            subjects={subjects}
            onQuizCompleted={(attemptId) =>
              handleNavigateView('quiz_result', { attemptId })
            }
            onBackToHub={() => handleNavigateView('quiz_hub')}
          />
        );

      case 'quiz_result':
        return (
          <DailyQuizResultScreen
            attemptId={viewParams.attemptId}
            subjects={subjects}
            onRetryQuiz={(sId, qId) =>
              handleNavigateView('quiz_runner', { subjectId: sId, quizId: qId, timer: 10 })
            }
            onBackToHub={() => handleNavigateView('quiz_hub')}
          />
        );

      case 'weak_topics':
        return (
          <WeakTopicsScreen
            subjects={subjects}
            onStartQuiz={(sId, qId) =>
              handleNavigateView('quiz_runner', { subjectId: sId, quizId: qId, timer: 10 })
            }
            onBackToHub={() => handleNavigateView('quiz_hub')}
          />
        );

      case 'revision':
        return (
          <RevisionReportScreen onBackToHub={() => handleNavigateView('quiz_hub')} />
        );

      case 'manage_chapters':
        return <ManageChaptersScreen subjects={subjects} chunks={chunks} onRefresh={refreshData} />;

      case 'quiz_settings':
        return (
          <DailyQuizSettingsScreen onBackToHub={() => handleNavigateView('quiz_hub')} />
        );

      case 'search':
        return (
          <StudySearchScreen
            initialQuery={viewParams.query || ''}
            onSelectChunk={handleSelectChunk}
            onBack={() => handleNavigateView('dashboard')}
          />
        );

      default:
        return (
          <StudyDashboardScreen
            subjects={subjects}
            chunks={chunks}
            onOpenAddContent={handleOpenAddContent}
            onOpenQuickQuiz={handleOpenQuickQuiz}
            onSelectChunk={handleSelectChunk}
          />
        );
    }
  };

  return (
    <SafeAreaView style={styles.safeContainer}>
      <StatusBar barStyle="light-content" backgroundColor="#0b0f19" />

      {/* Top Header - Sidebar open on Left, Brand in Center, Exit & Search on Right */}
      <View style={styles.topHeader}>
        {/* Left: Mobile Drawer Hamburger on mobile, Brand on desktop */}
        <View style={styles.leftActions}>
          {!isDesktop && (
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => setMobileDrawerVisible(true)}
              activeOpacity={0.7}
              accessibilityLabel="Open Sidebar"
            >
              <Ionicons name="menu" size={20} color="#cbd5e1" />
            </TouchableOpacity>
          )}

          {isDesktop && (
            <View style={styles.leftBrand}>
              <View style={[styles.headerIconBubble, { backgroundColor: currentFieldColor }]}>
                <Ionicons name={currentFieldIcon} size={14} color="#ffffff" />
              </View>
              <Text style={styles.headerBrandTitle} numberOfLines={1}>
                {currentFieldName}
              </Text>
            </View>
          )}
        </View>

        {/* Center: Brand Icon and title on mobile */}
        <View style={styles.centerBrand}>
          {!isDesktop && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 180 }}>
              <View style={[styles.headerIconBubble, { backgroundColor: currentFieldColor }]}>
                <Ionicons name={currentFieldIcon} size={14} color="#ffffff" />
              </View>
              <Text style={styles.headerBrandTitle} numberOfLines={1}>
                {currentFieldName}
              </Text>
            </View>
          )}
        </View>

        {/* Right: Quick Search & Exit to Study Hub */}
        <View style={styles.rightActions}>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => handleNavigateView('search')}
            activeOpacity={0.7}
            accessibilityLabel="Search"
          >
            <Ionicons name="search" size={16} color="#cbd5e1" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.exitBtn}
            onPress={onExit}
            activeOpacity={0.8}
            accessibilityLabel="Back to Study Folders"
          >
            <Ionicons name="arrow-back" size={15} color="#ffffff" />
            <Text style={styles.exitBtnText} numberOfLines={1}>
              {isDesktop ? '← Folders' : 'Folders'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Workspace Frame */}
      <View style={styles.mainSplitBody}>
        {/* Desktop Left Persistent Sidebar */}
        {isDesktop && (
          <View style={styles.desktopSidebarWrap}>
            <StudySidebarDrawer
              subjects={subjects}
              chunks={chunks}
              fieldName={currentFieldName}
              onOpenPromptConfig={() => setPromptModalVisible(true)}
              activeChunkId={viewParams.chunkId}
              activeView={activeView}
              onSelectChunk={handleSelectChunk}
              onNavigateView={handleNavigateView}
              onOpenAddContent={handleOpenAddContent}
              onAddSubject={handleAddSubject}
              onDeleteSubject={handleDeleteSubject}
              onDeleteChunk={handleDeleteChunk}
            />
          </View>
        )}

        {/* Right Active View Area */}
        <View style={styles.activeViewWrap}>{renderCurrentView()}</View>
      </View>

      {/* Mobile Drawer Modal - Slides/opens from LEFT side */}
      {!isDesktop && (
        <Modal
          visible={mobileDrawerVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setMobileDrawerVisible(false)}
        >
          <View style={styles.mobileDrawerOverlay}>
            <TouchableOpacity
              style={styles.mobileBackdrop}
              activeOpacity={1}
              onPress={() => setMobileDrawerVisible(false)}
            />
            <View style={styles.mobileDrawerSheet}>
              <View style={styles.mobileDrawerTopRow}>
                <Text style={styles.mobileDrawerTitle}>Study Navigator</Text>
                <TouchableOpacity onPress={() => setMobileDrawerVisible(false)}>
                  <Ionicons name="close" size={22} color="#94a3b8" />
                </TouchableOpacity>
              </View>

              <StudySidebarDrawer
                subjects={subjects}
                chunks={chunks}
                fieldName={currentFieldName}
                onOpenPromptConfig={() => {
                  setMobileDrawerVisible(false);
                  setPromptModalVisible(true);
                }}
                activeChunkId={viewParams.chunkId}
                activeView={activeView}
                onSelectChunk={handleSelectChunk}
                onNavigateView={handleNavigateView}
                onOpenAddContent={handleOpenAddContent}
                onAddSubject={handleAddSubject}
                onDeleteSubject={handleDeleteSubject}
                onDeleteChunk={handleDeleteChunk}
              />
            </View>
          </View>
        </Modal>
      )}

      {/* Add Content Modal */}
      <AddContentModal
        visible={addModalVisible}
        onClose={() => setAddModalVisible(false)}
        initialTarget={addTarget}
        fieldId={currentFieldId}
        fieldName={currentFieldName}
        subjects={subjects}
        chunks={chunks}
        onOpenPromptConfig={() => setPromptModalVisible(true)}
        onContentImported={() => {
          refreshData();
          setActiveView('dashboard');
        }}
      />

      {/* Quick Quiz Modal */}
      <StudyQuickQuizModal
        visible={quickQuizModalVisible}
        onClose={() => setQuickQuizModalVisible(false)}
        subjects={subjects}
        chunks={chunks}
        fieldId={currentFieldId}
        fieldName={currentFieldName}
        defaultSubjectId={quickQuizSubjectId}
        onQuizReady={handleQuizReady}
      />

      {/* AI System Prompt & Engine Setup Modal */}
      <StudyPromptConfigModal
        visible={promptModalVisible}
        onClose={() => setPromptModalVisible(false)}
        fieldId={currentFieldId}
        fieldName={currentFieldName}
        onPromptSaved={() => {
          refreshData();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeContainer: {
    flex: 1,
    backgroundColor: '#0b0f19',
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  topHeader: {
    paddingTop: SAFE_TOP_INSET,
    minHeight: 56 + SAFE_TOP_INSET,
    paddingBottom: 10,
    backgroundColor: '#0f172a',
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
    zIndex: 10,
  },
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  leftBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  exitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    flexShrink: 0,
  },
  exitBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  centerBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  headerIconBubble: {
    width: 26,
    height: 26,
    borderRadius: 7,
    backgroundColor: '#6366f1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBrandTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#f8fafc',
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  headerIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#1e293b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainSplitBody: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  desktopSidebarWrap: {
    width: 280,
    height: '100%',
  },
  activeViewWrap: {
    flex: 1,
    height: '100%',
    width: '100%',
    maxWidth: '100%',
    backgroundColor: '#0b0f19',
    overflow: 'hidden',
  },
  mobileDrawerOverlay: {
    flex: 1,
    position: 'relative',
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'stretch',
  },
  mobileBackdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  mobileDrawerSheet: {
    width: 290,
    maxWidth: '85%',
    backgroundColor: '#0f172a',
    height: '100%',
    zIndex: 10,
    elevation: 20,
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    borderRightWidth: 1,
    borderRightColor: '#1e293b',
  },
  mobileDrawerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  mobileDrawerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#f8fafc',
  },
});
