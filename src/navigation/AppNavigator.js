import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import SplashIntroScreen from '../screens/Auth/SplashIntroScreen';
import LoginScreen from '../screens/Auth/LoginScreen';
import RegisterScreen from '../screens/Auth/RegisterScreen';
import OnboardingScreen from '../screens/Auth/OnboardingScreen';
import WelcomeScreen from '../screens/Auth/WelcomeScreen';
import TabNavigator from './TabNavigator';
import ProfileScreen from '../screens/Profile/ProfileScreen';
import EditProfileScreen from '../screens/Profile/EditProfileScreen';
import SettingsScreen from '../screens/Settings/SettingsScreen';
import RewardsScreen from '../screens/Rewards/RewardsScreen';
import EmotionRegulationScreen from '../screens/Emotion/EmotionRegulationScreen';
import ImmediateReliefScreen from '../screens/Emotion/ImmediateReliefScreen';
import MindfulGrowthScreen from '../screens/Emotion/MindfulGrowthScreen';
import CognitivePowerScreen from '../screens/Emotion/CognitivePowerScreen';
import ChatbotScreen from '../screens/Chatbot/ChatbotScreen';
import ThoughtReframeScreen from '../screens/Reframe/ThoughtReframeScreen';
import QuestionnaireScreen from '../screens/Detection/QuestionnaireScreen';
import ReportsScreen from '../screens/Reports/ReportsScreen';
import AssessmentResultScreen from '../screens/Detection/AssessmentResultScreen';
import EFQuestionnaireScreen from '../screens/Detection/EFQuestionnaireScreen';
import EFAssessmentResultScreen from '../screens/Detection/EFAssessmentResultScreen';
import BalloonSession from '../screens/Emotion/BallonSession';
import SplashSession from '../screens/Emotion/SplashSession';
import GroundingSession from '../screens/Emotion/GroundingSession';
import HarmonicRipples from '../screens/Emotion/HarmonicRipples';
import NBackGame from '../screens/Emotion/NBackGame';
import RabbitHunterScreen from '../screens/Emotion/RabbitHunterScreen';
import StroopGame from '../screens/Emotion/StroopGame';
import PatternRecallGame from '../screens/Emotion/PatternRecallGame';
import TongueTwisterGame from '../screens/Emotion/TongueTwisterGame';
import SoundscapesScreen from '../screens/Emotion/SoundscapesScreen';
import TaskHistoryScreen from '../screens/Tasks/TaskHistoryScreen';
import ThemedBackButton from '../components/common/ThemedBackButton';
import BackToCoachChip from '../components/common/BackToCoachChip';
import CoachDoneCard from '../components/common/CoachDoneCard';
import { useTheme } from '../contexts/ThemeContext';

const Stack = createNativeStackNavigator();

export default function AppNavigator() {
  const { theme } = useTheme();

  return (
    <Stack.Navigator
      initialRouteName="Splash"
      screenLayout={({ route, navigation, children }) => (
        <>
          {children}
          <BackToCoachChip route={route} navigation={navigation} />
          <CoachDoneCard route={route} navigation={navigation} />
        </>
      )}
      screenOptions={{
        headerTintColor: theme.text,
        headerTitleStyle: { fontWeight: '700' },
        headerStyle: { backgroundColor: theme.background[0] },
        headerShadowVisible: false,
        headerBackVisible: false,
        headerLeft: () => <ThemedBackButton />,
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="Splash" component={SplashIntroScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Onboarding" component={OnboardingScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Welcome" component={WelcomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="MainTabs" component={TabNavigator} options={{ headerShown: false }} />
      <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
      <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ title: 'Edit Profile' }} />
      <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
      <Stack.Screen name="Rewards" component={RewardsScreen} options={{ title: 'Rewards' }} />
      <Stack.Screen name="EmotionRegulation" component={EmotionRegulationScreen} options={{ title: 'Emotion Regulation' }} />
      <Stack.Screen name="ImmediateRelief" component={ImmediateReliefScreen} options={{ title: 'Immediate Relief' }} />
      <Stack.Screen name="MindfulGrowth" component={MindfulGrowthScreen} options={{ title: 'Mindful Growth' }} />
      <Stack.Screen name="CognitivePower" component={CognitivePowerScreen} options={{ title: 'Cognitive Power' }} />
      <Stack.Screen name="BalloonSession" component={BalloonSession} options={{ headerShown: false, animation: 'fade' }} />
      
      <Stack.Screen name="SplashSession" component={SplashSession} options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="GroundingSession" component={GroundingSession} options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="HarmonicRipples" component={HarmonicRipples} options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="Soundscapes" component={SoundscapesScreen} options={{ headerShown: false, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="NBackGame" component={NBackGame} options={{ headerShown: false, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="RabbitHunter" component={RabbitHunterScreen} options={{ headerShown: false, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="StroopGame" component={StroopGame} options={{ headerShown: false, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="PatternRecallGame" component={PatternRecallGame} options={{ headerShown: false, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="TongueTwisterGame" component={TongueTwisterGame} options={{ headerShown: false, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="TaskHistory" component={TaskHistoryScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Chatbot" component={ChatbotScreen} options={{ title: 'AI Coach' }} />
      <Stack.Screen name="ThoughtReframe" component={ThoughtReframeScreen} options={{ title: 'Thought Reframing' }} />
      <Stack.Screen name="Questionnaire" component={QuestionnaireScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Reports" component={ReportsScreen} options={{ title: 'My Insights' }} />
      <Stack.Screen name="AssessmentResult" component={AssessmentResultScreen} options={{ headerShown: false }} />
      <Stack.Screen name="EFQuestionnaire" component={EFQuestionnaireScreen} options={{ headerShown: false }} />
      <Stack.Screen name="EFAssessmentResult" component={EFAssessmentResultScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}