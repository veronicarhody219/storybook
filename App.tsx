import React, { useState, useCallback, useEffect, useRef } from 'react';
import { StoryPage } from './types';
import { getPromptsFromSheet } from './services/googleSheetService';
import { generateStoryText, generateStoryImage } from './services/geminiService';
import Spinner from './components/Spinner';
import { BookIcon, ArrowLeftIcon, ArrowRightIcon, InfoIcon, SpeakerIcon, StopIcon, DownloadIcon, FolderDownloadIcon } from './components/icons';

declare const html2canvas: any;
declare const JSZip: any;
declare const saveAs: any;

const App: React.FC = () => {
    const [googleSheetUrl, setGoogleSheetUrl] = useState<string>('');
    const [storyPages, setStoryPages] = useState<StoryPage[]>([]);
    const [currentPage, setCurrentPage] = useState<number>(0);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [loadingMessage, setLoadingMessage] = useState<string>('');
    const [error, setError] = useState<string | null>(null);
    const [isReading, setIsReading] = useState<boolean>(false);
    const [autoRefresh, setAutoRefresh] = useState<boolean>(false);
    const [isUpdating, setIsUpdating] = useState<boolean>(false);
    const [isDownloading, setIsDownloading] = useState<boolean>(false);
    const [isZipping, setIsZipping] = useState<boolean>(false);
    
    const pollingIntervalRef = useRef<number | null>(null);
    const isPollingRef = useRef(false);
    const bookPageRef = useRef<HTMLDivElement>(null);

    const stopReading = useCallback(() => {
        window.speechSynthesis.cancel();
        setIsReading(false);
    }, []);

    useEffect(() => {
        return () => { // Cleanup on unmount
            if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
            stopReading();
        };
    }, [stopReading]);
    
    useEffect(() => {
        stopReading();
    }, [currentPage, stopReading]);

    useEffect(() => {
        const poll = async () => {
            if (isPollingRef.current) return;
            isPollingRef.current = true;
            
            try {
                const currentPagesCount = storyPages.length;
                const prompts = await getPromptsFromSheet(googleSheetUrl);
                if (prompts.length > currentPagesCount) {
                    setIsUpdating(true);
                    const newPrompts = prompts.slice(currentPagesCount);
                    const newlyGeneratedPages: StoryPage[] = [];
                    for (const prompt of newPrompts) {
                        const text = await generateStoryText(prompt.pagePrompt);
                        const imageUrl = await generateStoryImage(prompt.imagePrompt);
                        newlyGeneratedPages.push({ text, imageUrl });
                    }
                    setStoryPages(prevPages => [...prevPages, ...newlyGeneratedPages]);
                }
            } catch (err) {
                console.error("Polling error:", err);
            } finally {
                setIsUpdating(false);
                isPollingRef.current = false;
            }
        };

        if (autoRefresh && storyPages.length > 0 && !isLoading) {
            pollingIntervalRef.current = window.setInterval(poll, 30000);
        }

        return () => {
            if (pollingIntervalRef.current) {
                clearInterval(pollingIntervalRef.current);
                pollingIntervalRef.current = null;
            }
        };
    }, [autoRefresh, googleSheetUrl, storyPages.length, isLoading]);


    const handleGenerateStory = useCallback(async () => {
        if (!googleSheetUrl) {
            setError("Please provide a Google Sheet URL.");
            return;
        }

        setIsLoading(true);
        setError(null);
        setStoryPages([]);
        setCurrentPage(0);
        
        try {
            setLoadingMessage("Fetching prompts from your Google Sheet...");
            const prompts = await getPromptsFromSheet(googleSheetUrl);

            if (prompts.length === 0) {
                throw new Error("No valid prompts found in the Google Sheet. Please ensure it has 'Page Prompt' and 'Image Prompt' columns with data.");
            }

            const generatedPages: StoryPage[] = [];
            for (let i = 0; i < prompts.length; i++) {
                const prompt = prompts[i];
                setLoadingMessage(`Generating page ${i + 1} of ${prompts.length}: Creating story text...`);
                const text = await generateStoryText(prompt.pagePrompt);
                
                setLoadingMessage(`Generating page ${i + 1} of ${prompts.length}: Creating illustration...`);
                const imageUrl = await generateStoryImage(prompt.imagePrompt);

                generatedPages.push({ text, imageUrl });
                setStoryPages([...generatedPages]);
            }

        } catch (err: any) {
            setError(err.message || 'An unknown error occurred.');
        } finally {
            setIsLoading(false);
            setLoadingMessage('');
        }
    }, [googleSheetUrl]);
    
    const resetApp = () => {
        setGoogleSheetUrl('');
        setStoryPages([]);
        setCurrentPage(0);
        setIsLoading(false);
        setLoadingMessage('');
        setError(null);
        setAutoRefresh(false);
        stopReading();
    };

    const isVietnamese = (text: string) => /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/.test(text.toLowerCase());

    const handleToggleReadAloud = useCallback(() => {
        if (isReading) {
            stopReading();
        } else {
            const text = storyPages[currentPage]?.text;
            if (!text) return;

            const utterance = new SpeechSynthesisUtterance(text);
            utterance.lang = isVietnamese(text) ? 'vi-VN' : 'en-US';
            utterance.onend = () => setIsReading(false);
            utterance.onerror = (event) => {
                console.error('SpeechSynthesisUtterance.onerror', event);
                setError("Sorry, we couldn't read the story aloud. Your browser might not support this voice.");
                setIsReading(false);
            };

            window.speechSynthesis.speak(utterance);
            setIsReading(true);
        }
    }, [isReading, currentPage, storyPages, stopReading]);

    const handleDownloadPage = async () => {
        if (!bookPageRef.current || isDownloading) return;

        setIsDownloading(true);
        try {
            const canvas = await html2canvas(bookPageRef.current, {
                useCORS: true,
                backgroundColor: '#FBF6EE', // Match body background for consistency
                scale: 2, // Increase resolution
            });
            const dataUrl = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            link.href = dataUrl;
            link.download = `storybook-page-${currentPage + 1}.png`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } catch (err) {
            console.error("Failed to download page:", err);
            setError("Sorry, we couldn't download the page image.");
        } finally {
            setIsDownloading(false);
        }
    };
    
    const handleDownloadZip = async () => {
        if (isZipping) return;
        setIsZipping(true);
        setError(null);
        
        try {
            const zip = new JSZip();
            
            for (let i = 0; i < storyPages.length; i++) {
                const page = storyPages[i];
                // Add text file
                zip.file(`page_${i + 1}.txt`, page.text);
                
                // Add image file
                const imageBase64 = page.imageUrl.split(',')[1];
                if (imageBase64) {
                     zip.file(`page_${i + 1}.jpeg`, imageBase64, { base64: true });
                }
            }
            
            const content = await zip.generateAsync({ type: "blob" });
            saveAs(content, "storybook.zip");

        } catch (err) {
            console.error("Failed to create ZIP file:", err);
            setError("Sorry, we couldn't create the ZIP file for download.");
        } finally {
            setIsZipping(false);
        }
    };


    const renderInitialView = () => (
        <div className="text-center max-w-2xl mx-auto">
            <BookIcon className="w-24 h-24 text-primary mx-auto mb-6"/>
            <h1 className="text-4xl md:text-5xl font-bold font-serif mb-4 text-ink">AI Storybook Generator</h1>
            <p className="text-lg text-gray-600 mb-8">
                Transform your ideas from a Google Sheet into a beautifully illustrated storybook.
            </p>
            <div className="bg-white p-6 rounded-lg shadow-book">
                <input
                    type="text"
                    value={googleSheetUrl}
                    onChange={(e) => setGoogleSheetUrl(e.target.value)}
                    placeholder="Enter your public Google Sheet URL"
                    className="w-full px-4 py-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-primary focus:outline-none transition"
                    aria-label="Google Sheet URL Input"
                />
                 <div className="mt-4 p-4 bg-light-accent/30 text-secondary-dark rounded-lg flex items-start text-left text-sm">
                    <InfoIcon className="w-8 h-8 mr-3 flex-shrink-0 text-primary" />
                    <div>
                        <strong>Instructions:</strong> Create a public Google Sheet with two columns: <code className="bg-gray-200 p-1 rounded">Page Prompt</code> and <code className="bg-gray-200 p-1 rounded">Image Prompt</code>. Then, share it so 'Anyone with the link can view' and paste the URL above.
                    </div>
                </div>
                <label className="mt-4 flex items-center justify-center text-gray-600 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={autoRefresh}
                        onChange={(e) => setAutoRefresh(e.target.checked)}
                        className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary mr-2"
                    />
                    Automatically check for new pages
                </label>
                <button
                    onClick={handleGenerateStory}
                    disabled={isLoading}
                    className="mt-6 w-full bg-primary hover:bg-secondary text-white font-bold py-3 px-6 rounded-md transition-transform transform hover:scale-105 disabled:bg-gray-400 disabled:scale-100"
                >
                    Generate Your Storybook
                </button>
            </div>
        </div>
    );

    const renderLoadingView = () => (
        <div className="text-center flex flex-col items-center justify-center">
             <BookIcon className="w-24 h-24 text-primary mx-auto mb-6 animate-pulse"/>
             <h2 className="text-3xl font-serif text-ink mb-4">Your story is coming to life...</h2>
             <Spinner className="w-12 h-12 text-primary mb-4" />
             <p className="text-gray-600">{loadingMessage}</p>
        </div>
    );

    const renderErrorView = () => (
        <div className="text-center max-w-lg mx-auto bg-red-100 border-l-4 border-red-500 text-red-700 p-6 rounded-lg shadow-lg">
            <h2 className="text-2xl font-bold font-serif mb-3">Something went wrong</h2>
            <p className="mb-6">{error}</p>
            <button
                onClick={resetApp}
                className="bg-red-500 hover:bg-red-600 text-white font-bold py-2 px-6 rounded-md transition"
            >
                Try Again
            </button>
        </div>
    );

    const renderStorybookView = () => (
        <div className="w-full max-w-6xl mx-auto flex flex-col">
            <div ref={bookPageRef} className="bg-white rounded-lg shadow-book p-4 md:p-8 flex-grow">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 h-full">
                    <div className="flex items-center justify-center bg-gray-100 rounded-md overflow-hidden shadow-inner-page">
                        <img 
                            src={storyPages[currentPage].imageUrl} 
                            alt={`Illustration for page ${currentPage + 1}`} 
                            className="w-full h-full object-cover"
                        />
                    </div>
                    <div className="flex flex-col justify-center">
                        <p className="text-lg md:text-xl font-serif leading-relaxed text-ink mb-6">
                            {storyPages[currentPage].text}
                        </p>
                        <button
                            onClick={handleToggleReadAloud}
                            className="mt-4 flex items-center justify-center gap-2 px-6 py-2 bg-secondary hover:bg-primary text-white font-bold rounded-full transition w-48 mx-auto disabled:bg-gray-400"
                            aria-label={isReading ? 'Stop reading' : 'Read story aloud'}
                            disabled={isLoading || isUpdating}
                        >
                            {isReading ? <StopIcon className="w-5 h-5"/> : <SpeakerIcon className="w-5 h-5"/>}
                            {isReading ? 'Stop' : 'Read Aloud'}
                        </button>
                    </div>
                </div>
            </div>
            <div className="flex items-center justify-between mt-6 px-4">
                <button
                    onClick={() => setCurrentPage(p => p - 1)}
                    disabled={currentPage === 0}
                    className="flex items-center gap-2 px-6 py-2 bg-white rounded-full shadow-md hover:bg-light-accent disabled:opacity-50 disabled:cursor-not-allowed transition"
                    aria-label="Previous Page"
                >
                    <ArrowLeftIcon className="w-5 h-5"/> Previous
                </button>
                <span className="font-bold text-gray-600 flex items-center gap-2">
                    Page {currentPage + 1} of {storyPages.length}
                    {isUpdating && <Spinner className="w-4 h-4 text-primary" />}
                </span>
                <button
                    onClick={() => setCurrentPage(p => p + 1)}
                    disabled={currentPage === storyPages.length - 1}
                    className="flex items-center gap-2 px-6 py-2 bg-white rounded-full shadow-md hover:bg-light-accent disabled:opacity-50 disabled:cursor-not-allowed transition"
                    aria-label="Next Page"
                >
                    Next <ArrowRightIcon className="w-5 h-5"/>
                </button>
            </div>
            <div className="flex items-center justify-center gap-4 mt-6">
                 <button
                    onClick={handleDownloadPage}
                    disabled={isDownloading || isZipping}
                    className="flex items-center justify-center gap-2 px-6 py-2 bg-white rounded-full shadow-md hover:bg-light-accent disabled:opacity-50 disabled:cursor-not-allowed transition"
                    aria-label="Download Page"
                >
                    {isDownloading ? <Spinner className="w-5 h-5" /> : <DownloadIcon className="w-5 h-5"/>}
                    {isDownloading ? 'Downloading...' : 'Download Page'}
                </button>
                 <button
                    onClick={handleDownloadZip}
                    disabled={isZipping || isDownloading}
                    className="flex items-center justify-center gap-2 px-6 py-2 bg-white rounded-full shadow-md hover:bg-light-accent disabled:opacity-50 disabled:cursor-not-allowed transition"
                    aria-label="Download Storybook as ZIP"
                >
                    {isZipping ? <Spinner className="w-5 h-5" /> : <FolderDownloadIcon className="w-5 h-5"/>}
                    {isZipping ? 'Zipping...' : 'Download All'}
                </button>
                 <button
                    onClick={resetApp}
                    className="bg-primary hover:bg-secondary text-white font-bold py-2 px-8 rounded-full transition-transform transform hover:scale-105"
                >
                    Start Over
                </button>
            </div>
        </div>
    );

    return (
        <main className="min-h-screen w-full flex items-center justify-center p-4 md:p-8">
            {isLoading ? renderLoadingView() : 
             error ? renderErrorView() : 
             storyPages.length > 0 ? renderStorybookView() : 
             renderInitialView()}
        </main>
    );
};

export default App;