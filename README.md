# AIMS — ADHD Identification and Management System

**An AI-powered mobile application for ADHD screening, productivity, and personalized self-management.**

## Overview

AIMS is a Final Year Project designed to support individuals experiencing Attention Deficit Hyperactivity Disorder (ADHD) symptoms through machine learning, artificial intelligence, and interactive self-management tools.

The application combines ADHD risk screening, executive function assessment, intelligent task planning, focus management, habit tracking, emotional regulation, and personalized AI assistance within a unified mobile platform.

## Key Features

- **ADHD Risk Screening:** An 18-question assessment powered by a Random Forest machine learning model.
- **Explainable AI:** SHAP-based explanations to identify factors contributing to model predictions.
- **Executive Function Assessment:** Evaluation of executive functioning difficulties.
- **AI-Powered Chatbot:** Personalized assistance using large language models and Retrieval-Augmented Generation (RAG).
- **Intelligent Task Management:** Task creation, AI-generated subtasks, prioritization, and scheduling.
- **Focus Management:** Focus timers, session tracking, and productivity support.
- **Habit Tracking:** Daily routines, habit reminders, and streak monitoring.
- **Emotional Regulation:** Mood tracking, breathing exercises, meditation, and grounding activities.
- **Cognitive Training:** Interactive activities targeting attention, memory, and cognitive skills.
- **Gamification:** Coins, rewards, achievements, and motivational features.
- **Progress Monitoring:** Reports and insights into user activities and performance.

## Technology Stack

| Component | Technology |
|---|---|
| Mobile Application | React Native, Expo |
| Backend API | Node.js, Express.js |
| Machine Learning API | Python, Flask |
| Primary Database | Supabase (PostgreSQL) |
| Authentication | Supabase Auth |
| ADHD Classification | Random Forest |
| Productivity Modeling | XGBoost |
| Explainable AI | SHAP |
| Machine Learning Libraries | Scikit-learn, Pandas, NumPy |
| AI Agent Framework | LangChain, LangGraph |
| Knowledge Retrieval | Retrieval-Augmented Generation |
| Vector Database | Pinecone |
| Text Embeddings | Sentence Transformers, BGE |
| Version Control | Git, GitHub |
| Continuous Integration | GitHub Actions |
| Testing | Pytest, Node.js Test Runner |

## System Architecture

The system consists of five major components:

1. **Mobile Application:** Provides the user interface and interactive management features.
2. **Node.js Backend:** Handles API requests, authentication, application logic, and database operations.
3. **Python ML Service:** Performs ADHD risk prediction, SHAP explanations, and text embedding generation.
4. **Supabase:** Provides authentication and persistent application data storage.
5. **AI and RAG Layer:** Retrieves relevant ADHD-related knowledge and generates context-aware assistance.

## Machine Learning and Explainability

The ADHD screening module uses a Random Forest classifier to analyze questionnaire responses and generate a screening result.

SHAP (SHapley Additive exPlanations) is used to explain the contribution of individual features to model predictions.

Model evaluation includes:

- Accuracy
- Precision
- Recall
- F1-score
- Confusion matrix
- ROC curve
- Feature importance

The repository also contains productivity modeling and executive function assessment evaluation resources.

## AI-Powered Assistance

The AI assistant integrates large language models, contextual information, and retrieval-based knowledge to provide personalized ADHD management support.

The RAG pipeline uses document processing, text chunking, vector embeddings, and Pinecone-based retrieval to access relevant knowledge.

## Project Structure

    fyp26/
    ├── src/
    │   ├── components/
    │   ├── screens/
    │   ├── navigation/
    │   ├── contexts/
    │   ├── services/
    │   └── utils/
    ├── backend/
    │   ├── config/
    │   ├── routes/
    │   ├── middleware/
    │   ├── services/
    │   ├── models/
    │   ├── data/
    │   ├── scoring/
    │   ├── eval/
    │   ├── tests/
    │   ├── app.py
    │   ├── app.js
    │   ├── server.js
    │   └── requirements.txt
    ├── rag/
    │   ├── scripts/
    │   ├── raw/
    │   └── output/
    ├── supabase/
    ├── assets/
    ├── .github/workflows/
    ├── App.js
    ├── package.json
    └── README.md

## Installation and Setup

### Prerequisites

- Node.js and npm
- Python
- Git
- Expo development environment
- Supabase project
- Pinecone account
- API credentials for the configured AI providers

### 1. Clone the Repository

```bash
git clone https://github.com/Qurat-UlAin9/fyp26.git
cd fyp26
```

### 2. Install JavaScript Dependencies

```bash
npm install
```

### 3. Install Python Dependencies

```bash
cd backend
python -m venv .venv-backend
```

Activate the virtual environment on Windows:

```bash
.venv-backend\Scripts\activate
```

Install the dependencies:

```bash
pip install -r requirements.txt
```

### 4. Configure Environment Variables

Create a `backend/.env` file and configure the required credentials.

```env
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
ML_SERVICE_URL=http://127.0.0.1:5001
PYTHON_SERVICE_URL=http://127.0.0.1:5001
```

Configure the Pinecone and AI provider credentials according to the selected services.

For mobile development, configure the root `.env` file:

```env
EXPO_PUBLIC_API_URL=http://YOUR_LOCAL_IP:5000
```

Never commit private API keys, database credentials, or service role keys to GitHub.

### 5. Start the Python ML Service

From the backend directory:

```bash
python app.py
```

Default port: `5001`

### 6. Start the Node.js Backend

Open another terminal in the project root:

```bash
npm run backend
```

Default port: `5000`

### 7. Start the Mobile Application

Open another terminal in the project root:

```bash
npm start
```

Launch the application using a compatible Expo development environment.

## Testing and Evaluation

The project includes automated tests and evaluation resources for:

- Backend functionality
- ADHD screening
- Executive function scoring
- AI agent behavior
- Knowledge retrieval
- Task planning
- AI response safety

JavaScript tests can be executed using:

```bash
npm test
```

Evaluation scripts and generated reports are available in `backend/eval/`.

## Future Enhancements

- Further clinical validation of the ADHD screening model.
- Improved personalization and adaptive recommendations.
- Enhanced privacy and security mechanisms.
- Expanded multilingual support.
- Improved accessibility and performance.

## Project Team

**Developed by:**

- Maria Noor
- Qurat-Ul-Ain Bibi

**Supervisor:** Dr. Tahira Sadaf

**Institution:** COMSATS University Islamabad, Attock Campus

**Project Type:** BS Computer Science — Final Year Project

## Disclaimer

AIMS is an academic project intended for ADHD screening, awareness, and self-management support. It is not a clinically validated diagnostic tool and does not replace professional medical advice, diagnosis, or treatment.
